package com.devlife.persistence;

import com.devlife.auth.AuthService;
import com.devlife.auth.AuthStore;
import com.devlife.auth.OwnershipStore;
import com.devlife.runtime.BridgeWatchdog;
import com.devlife.runtime.RuntimeLog;
import com.devlife.events.LearningEventStore;
import com.devlife.governance.GovernanceStore;
import com.devlife.sync.SyncService;
import com.devlife.runtime.RuntimeMonitor;

import java.io.IOException;

// Starts the storage bridge the browser talks to.
//
//   mvn exec:java -Ddevlife.main=com.devlife.persistence.StorageServerRunner
//   ... -Dexec.args=--init-schema     creates the database and the tables, then exits
//   ... -Dexec.args=--check           prints whether storage works, then exits
//
// `npm run devlife` starts it for you, after validating MySQL (docs/runtime.md).
// The bridge itself survives MySQL being down: it keeps answering, reports the
// outage on /api/health and reconnects by itself when MySQL is back.
//
// The app works without it: with storage.mode=local nothing here is needed.
public final class StorageServerRunner {

    private StorageServerRunner() {
    }

    public static void main(String[] args) throws Exception {
        StorageConfig config = StorageConfig.load();

        System.out.println(config);

        if (args.length > 0 && args[0].equals("--init-schema")) {
            if (!config.mode().usesMySql()) {
                System.err.println("storage.mode=local: nada a instalar. Defina storage.mode=mysql ou hybrid.");
                System.exit(2);
            }

            try {
                OwnershipMigration.Report report = SchemaInstaller.install(config);

                System.out.println("Schema pronto em '" + config.database() + "'.");
                System.out.println(report.ownerName() == null
                        ? "Ainda não há administrador inicial: os dados de aprendizado (se houver) passam a ser dele quando existir."
                        : "Dono dos dados de aprendizado existentes: " + report.ownerName() + " (" + report.ownerId() + ")");

                for (OwnershipMigration.TableReport table : report.tables()) {
                    System.out.printf("  %-18s linhas antes: %-6d depois: %-6d atribuídas ao dono: %d%n", table.table(),
                            table.before(), table.after(), table.assigned());
                }

                System.out.println("Linhas preservadas: " + (report.rowsPreserved() ? "sim" : "NÃO"));
                System.out.println("Dispositivos registrados a partir das sessões: " + report.devicesRegistered());
                RuntimeLog.info("migration", "schema instalado em '" + config.database() + "'");
            } catch (StorageException e) {
                System.err.println("Não foi possível instalar o schema [" + e.code() + "]: " + e.getMessage());
                RuntimeLog.error("migration-failed", "[" + e.code() + "] " + e.getMessage());
                System.exit(1);
            }

            return;
        }

        // Waits for MySQL (it may still be starting in the cluster) and creates the tables if needed.
        // It never aborts the startup: the bridge reports a database outage on /api/health.
        boolean checkOnly = args.length > 0 && args[0].equals("--check");

        if (config.mode().usesMySql() && !checkOnly) {
            DatabaseBootstrap.awaitAndInstall(config);
        }

        // Null when MySQL is not used (storage.mode=local).
        ConnectionPool pool = config.mode().usesMySql() ? new ConnectionPool(config) : null;
        StorageProvider provider = pool != null ? new MySqlStorageProvider(config, pool) : new DisabledStorageProvider();

        if (args.length > 0 && args[0].equals("--check")) {
            StorageHealth health = provider.health();

            System.out.println("storage: " + health.status()
                    + (health.errorCode() == null ? "" : " [" + health.errorCode() + "] " + health.message()));
            System.exit(health.status().equals("error") ? 1 : 0);
        }

        AuthStore accounts = pool != null ? new AuthStore(config, pool) : null;
        OwnershipStore ownership = pool != null ? new OwnershipStore(config, pool) : null;
        AuthService auth = accounts != null ? new AuthService(accounts, ownership) : null;
        RuntimeMonitor monitor = new RuntimeMonitor(pool, provider, accounts, ownership);
        SyncService sync = pool != null && provider instanceof MySqlStorageProvider mysql ? new SyncService(config, pool, mysql) : null;
        LearningEventStore events = pool != null ? new LearningEventStore(config, pool) : null;
        GovernanceStore governance = pool != null ? new GovernanceStore(config, pool) : null;
        StorageApiServer server = new StorageApiServer(config, provider, auth, monitor, ownership, sync, events, governance);

        if (events != null) {
            monitor.setEventStatistics(events::statistics);
        }

        if (sync != null) {
            monitor.setSyncStatistics(sync::statistics);
        }

        RuntimeLog.info("startup", "ponte iniciando (pid " + ProcessHandle.current().pid() + "): " + config);

        // Fora do servidor HTTP: um vigia que pergunta à própria ponte, como um cliente, se ela atende; e o
        // registro (com a pilha) de qualquer thread que morra por exceção.
        BridgeWatchdog watchdog = new BridgeWatchdog(server, () -> Runtime.getRuntime().halt(BridgeWatchdog.EXIT_PARTIAL_FAILURE));

        watchdog.installUncaughtHandler();
        monitor.setBridgeStatus(watchdog::status);

        try {
            // The first pass initializes the sync layer, the device registry and the
            // accounts check: the bridge reports them on /api/health from its first answer.
            monitor.start();
            server.start();
        } catch (IOException e) {
            System.err.println("Não foi possível escutar em 127.0.0.1:" + config.apiPort() + ": " + e.getMessage());
            RuntimeLog.error("startup-failed", "não foi possível escutar em 127.0.0.1:" + config.apiPort() + ": " + e.getMessage());
            System.exit(1);
        }

        watchdog.start();

        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            RuntimeLog.info("shutdown", "ponte encerrando (pid " + watchdog.pid() + ")");

            // Nada no encerramento pode deixar a JVM pendurada: uma trava ali é "processo vivo e HTTP morto".
            Thread backstop = new Thread(() -> {
                try {
                    Thread.sleep(8_000);
                } catch (InterruptedException e) {
                    return;
                }

                RuntimeLog.error("shutdown-timeout", "o encerramento passou de 8s; forçando a saída");
                Runtime.getRuntime().halt(1);
            }, "devlife-shutdown-backstop");

            backstop.setDaemon(true);
            backstop.start();
            watchdog.close();
            server.stop();
            monitor.close();

            if (pool != null) {
                pool.close();
            }
        }, "devlife-shutdown"));

        RuntimeLog.info("ready", "ponte (pid " + watchdog.pid() + ") escutando em 127.0.0.1:" + config.apiPort() + " (modo "
                + config.mode().id() + "), plataforma " + monitor.overall());
        System.out.println("Ponte de armazenamento em http://127.0.0.1:" + config.apiPort()
                + " (modo " + config.mode().id() + "). Ctrl+C para parar.");

        // A vida da JVM é explícita: esta thread fica até o encerramento (sinal ou halt do vigia). Nada mais
        // a segura: sem isto, só o dispatcher HTTP (a única thread não daemon) a manteria viva, e reiniciar o
        // HTTP deixaria a JVM sem motivo para existir.
        try {
            new java.util.concurrent.CountDownLatch(1).await();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
