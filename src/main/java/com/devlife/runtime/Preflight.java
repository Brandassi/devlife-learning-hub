package com.devlife.runtime;

import com.devlife.persistence.JdbcDriver;
import com.devlife.persistence.MySqlStorageProvider;
import com.devlife.persistence.OwnershipMigration;
import com.devlife.persistence.SqlErrors;
import com.devlife.persistence.StorageConfig;
import com.devlife.persistence.StorageException;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;

// As verificações de MySQL que `npm run devlife` faz antes de iniciar qualquer coisa, na
// ordem do pipeline:
//
//   storage-mode   a ponte precisa poder usar o MySQL (as contas dependem dele)
//   mysql          host, porta, credenciais e o banco
//   tables         todas as tabelas em que a plataforma guarda dados
//   auth-schema    colunas e chaves em que o sistema de contas se apoia
//   ownership      cada dado de aprendizado tem dono (Sprint 22)
//
// Para na primeira falha e diz o que falhou, por quê e como corrigir. Somente leitura:
// nunca cria, altera ou grava nada (a migração é um comando à parte).
public final class Preflight {

    // O que falhou, por quê e como corrigir (Result.ok: detail diz o que foi encontrado).
    // reason: o launcher decide o que fazer sozinho com ele. "missing-database" e "empty-database" são um
    // banco novo (nada a perder: o schema pode ser instalado na hora); vazio quando não há o que decidir.
    public record Result(String step, boolean ok, String detail, String what, String why, List<String> fix,
            String reason) {

        static Result ok(String step, String detail) {
            return new Result(step, true, detail, "", "", List.of(), "");
        }

        static Result failed(String step, String what, String why, List<String> fix) {
            return new Result(step, false, "", what, why, fix, "");
        }

        static Result failed(String step, String what, String why, List<String> fix, String reason) {
            return new Result(step, false, "", what, why, fix, reason);
        }
    }

    // Os nomes lógicos do sprint (timeline, reviews) são timeline_events e review_history no
    // schema; users e auth_sessions são as contas; devices, sync_events e conflict_records
    // são a base de propriedade e multi-dispositivo.
    public static final List<String> REQUIRED_TABLES;

    static final Map<String, List<String>> AUTH_COLUMNS = new LinkedHashMap<>();
    static final Map<String, List<String>> AUTH_KEYS = new LinkedHashMap<>();

    private static final String ENV_FILE = "~/.config/devlife/.env";
    private static final String MIGRATE = "npm run devlife:migrate";

    static {
        List<String> tables = new ArrayList<>(MySqlStorageProvider.TABLES);

        tables.add("users");
        tables.add("auth_sessions");
        tables.addAll(MySqlStorageProvider.OWNERSHIP_TABLES);
        tables.add("schema_migrations");
        REQUIRED_TABLES = List.copyOf(tables);

        AUTH_COLUMNS.put("users", List.of("id", "first_name", "last_name", "username", "phone", "email",
                "password_hash", "role", "status", "bootstrap_slot", "created_by", "created_at", "updated_at",
                "last_login_at"));
        AUTH_COLUMNS.put("auth_sessions", List.of("id", "token_hash", "user_id", "device_id", "user_agent",
                "remember", "created_at", "last_seen_at", "expires_at", "revoked_at"));
        AUTH_COLUMNS.put("devices", List.of("owner_user_id", "id", "name", "user_agent", "first_seen_at",
                "last_seen_at", "revoked_at"));
        AUTH_KEYS.put("users", List.of("uq_users_username", "uq_users_email", "uq_users_bootstrap"));
        AUTH_KEYS.put("auth_sessions", List.of("uq_sessions_token", "ix_sessions_owner_device"));
    }

    private Preflight() {
    }

    // Os passos em ordem, até o primeiro que falha.
    public static List<Result> run(StorageConfig config) {
        List<Result> results = new ArrayList<>();
        List<Function<StorageConfig, Result>> steps = List.of(
                Preflight::storageMode, Preflight::mysql, Preflight::tables, Preflight::authSchema,
                Preflight::ownership);

        for (Function<StorageConfig, Result> step : steps) {
            Result result = step.apply(config);

            results.add(result);

            if (!result.ok()) {
                break;
            }
        }

        return results;
    }

    private static Result storageMode(StorageConfig config) {
        if (config.mode().usesMySql()) {
            return Result.ok("storage-mode", "storage.mode=" + config.mode().id());
        }

        return Result.failed("storage-mode", "O armazenamento está em modo local",
                "Com storage.mode=local a ponte não usa o MySQL, e as contas e os dados por usuário dependem dele.",
                List.of("Defina storage.mode=hybrid em config/storage.properties (ou DEVLIFE_STORAGE_MODE=hybrid)."));
    }

    private static Result mysql(StorageConfig config) {
        try {
            JdbcDriver.register();

            try (Connection server = DriverManager.getConnection(config.jdbcUrl(false), config.user(),
                    config.password())) {
                server.isValid(2);
            }

            try (Connection database = DriverManager.getConnection(config.jdbcUrl(true), config.user(),
                    config.password())) {
                database.isValid(2);
            }
        } catch (StorageException e) {
            return failure("mysql", config, e);
        } catch (SQLException e) {
            return failure("mysql", config, SqlErrors.translate(e, config));
        }

        return Result.ok("mysql", config.user() + "@" + config.host() + ":" + config.port() + "/" + config.database());
    }

    private static Result failure(String step, StorageConfig config, StorageException e) {
        String where = config.host() + ":" + config.port();

        return switch (e.code()) {
            case INVALID_CREDENTIALS -> Result.failed(step, "O MySQL recusou o usuário '" + config.user() + "'",
                    "Usuário ou senha incorretos, ou o usuário não tem acesso ao banco '" + config.database() + "' ("
                            + e.getMessage() + ").",
                    List.of("Confira DEVLIFE_MYSQL_USER e DEVLIFE_MYSQL_PASSWORD em " + ENV_FILE + ".",
                            "Dê acesso ao usuário: GRANT ALL ON " + config.database() + ".* TO '" + config.user()
                                    + "'@'localhost';"));
            case MISSING_DATABASE -> Result.failed(step, "O banco '" + config.database() + "' não existe",
                    "O MySQL respondeu, mas não há um banco com esse nome.",
                    List.of("Rode: " + MIGRATE + " (cria o banco e as tabelas)."), "missing-database");
            default -> Result.failed(step, "Não foi possível conectar ao MySQL em " + where,
                    "O MySQL não respondeu: " + e.getMessage() + ".",
                    List.of("MySQL desligado? Inicie com: sudo service mysql start",
                            "Confira DEVLIFE_MYSQL_HOST (" + config.host() + ") e DEVLIFE_MYSQL_PORT (" + config.port()
                                    + ") em " + ENV_FILE + "."));
        };
    }

    private static Result tables(StorageConfig config) {
        try (Connection db = DriverManager.getConnection(config.jdbcUrl(true), config.user(), config.password());
                PreparedStatement q = db.prepareStatement(
                        "SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()");
                ResultSet rows = q.executeQuery()) {
            Set<String> present = new TreeSet<>();

            while (rows.next()) {
                present.add(rows.getString(1).toLowerCase());
            }

            List<String> missing = REQUIRED_TABLES.stream().filter(table -> !present.contains(table)).toList();

            if (missing.size() == REQUIRED_TABLES.size()) {
                return Result.failed("tables", "O banco '" + config.database() + "' está vazio",
                        "Nenhuma tabela do DevLife existe ainda: é uma instalação nova.",
                        List.of("Rode: " + MIGRATE + " (instala o schema; o launcher faz isso sozinho em um banco novo)."),
                        "empty-database");
            }

            if (!missing.isEmpty()) {
                return Result.failed("tables", "Faltam tabelas no banco '" + config.database() + "' (migração necessária)",
                        "Tabelas ausentes: " + String.join(", ", missing) + ".",
                        List.of("Rode: " + MIGRATE));
            }

            return Result.ok("tables", REQUIRED_TABLES.size() + " tabelas presentes");
        } catch (SQLException e) {
            return failure("tables", config, SqlErrors.translate(e, config));
        }
    }

    private static Result authSchema(StorageConfig config) {
        try (Connection db = DriverManager.getConnection(config.jdbcUrl(true), config.user(), config.password())) {
            List<String> problems = new ArrayList<>();

            for (Map.Entry<String, List<String>> table : AUTH_COLUMNS.entrySet()) {
                Set<String> columns = names(db, "SELECT column_name FROM information_schema.columns"
                        + " WHERE table_schema = DATABASE() AND table_name = ?", table.getKey());

                table.getValue().stream().filter(column -> !columns.contains(column))
                        .forEach(column -> problems.add("coluna " + table.getKey() + "." + column));
            }

            for (Map.Entry<String, List<String>> table : AUTH_KEYS.entrySet()) {
                Set<String> keys = names(db, "SELECT DISTINCT index_name FROM information_schema.statistics"
                        + " WHERE table_schema = DATABASE() AND table_name = ?", table.getKey());

                table.getValue().stream().filter(key -> !keys.contains(key))
                        .forEach(key -> problems.add("chave " + table.getKey() + "." + key));
            }

            if (!problems.isEmpty()) {
                return Result.failed("auth-schema", "O schema de autenticação está inválido",
                        "Faltam: " + String.join(", ", problems) + ".",
                        List.of("Execute a migração: " + MIGRATE));
            }

            return Result.ok("auth-schema", "users, auth_sessions e devices conferem com o schema esperado");
        } catch (SQLException e) {
            return failure("auth-schema", config, SqlErrors.translate(e, config));
        }
    }

    // Cada tabela de dados de aprendizado tem user_id obrigatório, e a migração de
    // propriedade está registrada.
    private static Result ownership(StorageConfig config) {
        try (Connection db = DriverManager.getConnection(config.jdbcUrl(true), config.user(), config.password())) {
            List<String> problems = new ArrayList<>();

            for (String table : MySqlStorageProvider.TABLES) {
                Set<String> required = names(db, "SELECT column_name FROM information_schema.columns"
                        + " WHERE table_schema = DATABASE() AND table_name = ? AND column_name = 'user_id'"
                        + " AND is_nullable = 'NO'", table);

                if (required.isEmpty()) {
                    problems.add(table + " sem user_id obrigatório");
                }
            }

            if (!OwnershipMigration.isRecorded(db)) {
                problems.add("migração 2 (propriedade) não registrada");
            }

            if (!OwnershipMigration.isRecorded(db, OwnershipMigration.SYNC_VERSION)) {
                problems.add("migração 3 (sincronização entre dispositivos) não registrada");
            }

            if (!OwnershipMigration.isRecorded(db, OwnershipMigration.EVENTS_VERSION)) {
                problems.add("migração 4 (registro de eventos de aprendizado) não registrada");
            }

            if (!problems.isEmpty()) {
                return Result.failed("ownership", "Os dados de aprendizado ainda não têm dono (migração de propriedade necessária)",
                        "Pendências: " + String.join(", ", problems) + ".",
                        List.of("Rode: " + MIGRATE + " (atribui os dados existentes ao administrador inicial, sem perder nada)."));
            }

            return Result.ok("ownership", "todos os dados de aprendizado pertencem a um usuário");
        } catch (SQLException e) {
            return failure("ownership", config, SqlErrors.translate(e, config));
        }
    }

    private static Set<String> names(Connection db, String sql, String table) throws SQLException {
        try (PreparedStatement q = db.prepareStatement(sql)) {
            q.setString(1, table);

            try (ResultSet rows = q.executeQuery()) {
                Set<String> found = new TreeSet<>();

                while (rows.next()) {
                    found.add(rows.getString(1).toLowerCase());
                }

                return found;
            }
        }
    }
}
