package com.devlife.runtime;

import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

// Vigia a própria ponte por fora do servidor HTTP.
//
// O RuntimeMonitor vigia o MySQL, e vive de threads que nada têm a ver com o HTTP: se o HTTP morrer
// (threads presas, o laço do servidor quebrado), ele continua dizendo "tudo bem" para ninguém. Este vigia
// pergunta à própria ponte, como qualquer cliente faria, a cada 15 segundos:
//
//   o PID                     quem sou eu
//   a porta está escutando?   uma conexão TCP abre?
//   o health responde?        GET /api/health volta 200 com o JSON do DevLife?
//
// Processo vivo e health mudo é uma FALHA PARCIAL (BRIDGE PARTIAL FAILURE), a pior de todas: parece
// de pé e não atende. Passados 30 segundos (3 respostas ruins seguidas):
//
//   1. o servidor HTTP é reiniciado dentro da mesma JVM;
//   2. se o health continuar mudo por mais 30 segundos, a JVM é encerrada (halt) para que o launcher
//      (npm run devlife) a suba de novo.
//
// Um thread que morre por exceção também deixa o rastro da pilha em logs/runtime.log, e a morte do
// dispatcher HTTP pula a espera.
public final class BridgeWatchdog implements AutoCloseable {

    // O que o vigia precisa saber do servidor HTTP, sem depender da classe dele.
    public interface Http {
        void restart() throws IOException;

        int port();

        long restarts();
    }

    public static final int EXIT_PARTIAL_FAILURE = 70;

    static final long INTERVAL_SECONDS = 15;
    static final long GRACE_MILLIS = 30_000;
    static final int MIN_FAILURES = 3;
    private static final long RESTART_MILLIS = 10_000;
    private static final int CONNECT_MS = 1_000;
    private static final int READ_MS = 3_000;
    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;

    public record Probe(boolean listening, boolean http, long millis, String reason) {
    }

    private final Http http;
    private final Runnable terminate;
    private final long pid = ProcessHandle.current().pid();
    private final ScheduledExecutorService scheduler;

    private volatile Probe last;
    private volatile Instant lastAt;
    private volatile long failingSince;
    private volatile int failures;
    private volatile long restartedAt;
    private volatile boolean dispatcherDied;
    private volatile long partialFailures;

    // terminate: o que encerra a JVM de verdade (em produção, halt(70); nos testes, um registro).
    public BridgeWatchdog(Http http, Runnable terminate) {
        this.http = http;
        this.terminate = terminate;
        this.scheduler = Executors.newSingleThreadScheduledExecutor(task -> {
            Thread thread = new Thread(task, "devlife-bridge-watchdog");

            thread.setDaemon(true);
            return thread;
        });
    }

    public long pid() {
        return pid;
    }

    public void start() {
        scheduler.scheduleWithFixedDelay(this::safeCycle, INTERVAL_SECONDS, INTERVAL_SECONDS, TimeUnit.SECONDS);
    }

    // Instala o registro de threads que morrem por exceção, com a pilha.
    public void installUncaughtHandler() {
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            StringBuilder stack = new StringBuilder();
            StackTraceElement[] frames = error.getStackTrace();

            for (int i = 0; i < Math.min(frames.length, 25); i++) {
                stack.append("\n    at ").append(frames[i]);
            }

            RuntimeLog.error("uncaught-exception", "thread '" + thread.getName() + "' morreu: " + error + stack);

            if (thread.getName().startsWith("HTTP-Dispatcher")) {
                dispatcherDied = true;
                RuntimeLog.error("BRIDGE PARTIAL FAILURE", "o dispatcher HTTP morreu: o servidor deixou de atender; recuperando já");
                scheduler.execute(this::safeCycle);
            }
        });
    }

    // Um ciclo; público para os testes dirigirem o relógio.
    public void cycle() {
        long now = System.currentTimeMillis();
        Probe probe = probe(http.port());

        last = probe;
        lastAt = Instant.now();

        String where = "pid=" + pid + " porta=" + http.port() + " escutando=" + yes(probe.listening())
                + " health=" + yes(probe.http());

        if (probe.http()) {
            if (failures > 0) {
                RuntimeLog.info("bridge-recovered", where + " (voltou a responder em " + probe.millis() + " ms depois de "
                        + failures + " falha(s))");
            } else {
                RuntimeLog.info("bridge-probe", where + " (" + probe.millis() + " ms)");
            }

            failures = 0;
            failingSince = 0;
            restartedAt = 0;
            dispatcherDied = false;

            return;
        }

        failures++;

        if (failingSince == 0) {
            failingSince = now;
            partialFailures++;
        }

        long down = now - failingSince;

        RuntimeLog.error("BRIDGE PARTIAL FAILURE", where + " motivo=" + probe.reason() + " há " + down / 1000
                + "s: o processo está vivo e a ponte não atende");

        boolean overdue = dispatcherDied || (failures >= MIN_FAILURES && down >= GRACE_MILLIS);

        if (!overdue) {
            return;
        }

        if (restartedAt == 0) {
            recoverHttp(now);
        } else if (now - restartedAt >= GRACE_MILLIS) {
            RuntimeLog.error("bridge-terminate", "o health continua mudo " + (now - restartedAt) / 1000
                    + "s depois de reiniciar o HTTP: encerrando a JVM (código " + EXIT_PARTIAL_FAILURE
                    + ") para o launcher subir a ponte de novo");
            terminate.run();
        }
    }

    // O remédio também é vigiado: reiniciar roda em outra thread, com 10 segundos. Se travar, ou falhar
    // (a porta não solta), não adianta esperar mais: a JVM é encerrada para o launcher subir outra.
    private void recoverHttp(long now) {
        restartedAt = now;
        dispatcherDied = false;

        Throwable[] failure = new Throwable[1];
        Thread restarter = new Thread(() -> {
            try {
                http.restart();
            } catch (IOException | RuntimeException e) {
                failure[0] = e;
            }
        }, "devlife-http-restart");

        restarter.setDaemon(true);
        restarter.start();

        try {
            restarter.join(RESTART_MILLIS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }

        if (restarter.isAlive() || failure[0] != null) {
            RuntimeLog.error("http-restart-failed", restarter.isAlive()
                    ? "o reinício do servidor HTTP travou (" + RESTART_MILLIS / 1000 + "s): encerrando a JVM para o launcher subir a ponte de novo"
                    : "não foi possível reiniciar o servidor HTTP (" + failure[0] + "): encerrando a JVM para o launcher subir a ponte de novo");
            terminate.run();
        }
    }

    private void safeCycle() {
        try {
            cycle();
        } catch (RuntimeException e) {
            RuntimeLog.error("watchdog-error", "o vigia da ponte falhou neste ciclo: " + e);
        }
    }

    // Pergunta à ponte como um cliente: abre a porta e pede /api/health.
    static Probe probe(int port) {
        long began = System.nanoTime();
        boolean listening;

        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(InetAddress.getLoopbackAddress(), port), CONNECT_MS);
            listening = true;
        } catch (IOException e) {
            return new Probe(false, false, 0, "porta fechada (" + e.getMessage() + ")");
        }

        HttpURLConnection connection = null;

        try {
            connection = (HttpURLConnection) URI.create("http://127.0.0.1:" + port + "/api/health").toURL().openConnection();
            connection.setConnectTimeout(CONNECT_MS);
            connection.setReadTimeout(READ_MS);
            connection.setUseCaches(false);

            int code = connection.getResponseCode();

            try (InputStream in = code < 400 ? connection.getInputStream() : connection.getErrorStream()) {
                String body = in == null ? "" : new String(in.readNBytes(64 * 1024), StandardCharsets.UTF_8);
                long millis = (System.nanoTime() - began) / 1_000_000;

                return code == 200 && body.contains("\"status\"")
                        ? new Probe(listening, true, millis, "")
                        : new Probe(listening, false, millis, "resposta inesperada (HTTP " + code + ")");
            }
        } catch (java.net.SocketTimeoutException e) {
            return new Probe(listening, false, (System.nanoTime() - began) / 1_000_000,
                    "a porta aceita conexões mas ninguém responde (sem resposta em " + READ_MS / 1000 + "s)");
        } catch (IOException e) {
            return new Probe(listening, false, (System.nanoTime() - began) / 1_000_000, "erro de rede: " + e);
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    private static String yes(boolean value) {
        return value ? "SIM" : "NÃO";
    }

    // O estado, para /api/platform/health (administradores).
    public ObjectNode status() {
        ObjectNode node = JSON.objectNode();
        Probe probe = last;

        node.put("pid", pid);
        node.put("port", http.port());
        node.put("listening", probe != null && probe.listening());
        node.put("httpReachable", probe != null && probe.http());
        node.put("lastProbeAt", lastAt == null ? null : lastAt.toString());
        node.put("consecutiveFailures", failures);
        node.put("partialFailures", partialFailures);
        node.put("httpRestarts", http.restarts());
        return node;
    }

    @Override
    public void close() {
        scheduler.shutdownNow();
    }
}
