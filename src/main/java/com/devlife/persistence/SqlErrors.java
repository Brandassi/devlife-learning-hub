package com.devlife.persistence;

import java.net.ConnectException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.sql.SQLException;

// Turns what JDBC throws into the failures the app distinguishes.
public final class SqlErrors {

    private SqlErrors() {
    }

    public static StorageException translate(SQLException error, StorageConfig config) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof ConnectException connect
                    && String.valueOf(connect.getMessage()).toLowerCase().contains("refused")) {
                return new StorageException(StorageErrorCode.CONNECTION_REFUSED,
                        "Connection refused by " + config.host() + ":" + config.port(), error);
            }

            if (cause instanceof UnknownHostException) {
                return new StorageException(StorageErrorCode.DATABASE_UNAVAILABLE,
                        "Unknown database host '" + config.host() + "'", error);
            }

            if (cause instanceof SocketTimeoutException) {
                return new StorageException(StorageErrorCode.DATABASE_UNAVAILABLE,
                        "Timed out talking to " + config.host() + ":" + config.port(), error);
            }
        }

        int code = error.getErrorCode();
        String state = error.getSQLState() == null ? "" : error.getSQLState();

        // 1045 access denied for user, 1044 no access to the database,
        // 1698 access denied (auth plugin), 1251 client auth protocol.
        if (code == 1045 || code == 1044 || code == 1698 || code == 1251 || state.equals("28000")) {
            return new StorageException(StorageErrorCode.INVALID_CREDENTIALS,
                    "MySQL rejected the user '" + config.user() + "': " + error.getMessage(), error);
        }

        if (code == 1049) {
            return new StorageException(StorageErrorCode.MISSING_DATABASE,
                    "Database '" + config.database() + "' does not exist", error);
        }

        // 1062 duplicate key, 1452 foreign key: the data sent contradicts itself.
        if (code == 1062 || code == 1452) {
            return new StorageException(StorageErrorCode.INVALID_DATA, error.getMessage(), error);
        }

        // 1146 table does not exist; 1054/1051 are the same problem for columns.
        if (code == 1146 || code == 1054 || code == 1051 || state.equals("42S02")) {
            return new StorageException(StorageErrorCode.MISSING_SCHEMA,
                    "The DevLife tables are missing in '" + config.database() + "': " + error.getMessage(), error);
        }

        if (state.startsWith("08")) {
            return new StorageException(StorageErrorCode.DATABASE_UNAVAILABLE,
                    "Lost the connection to MySQL: " + error.getMessage(), error);
        }

        return new StorageException(StorageErrorCode.INTERNAL, error.getMessage(), error);
    }
}
