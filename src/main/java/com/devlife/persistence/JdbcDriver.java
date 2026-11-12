package com.devlife.persistence;

import java.sql.DriverManager;

// Registers the MySQL driver by name. DriverManager finds drivers through
// ServiceLoader on the thread that first uses it, which misses the driver when
// the classes are loaded by a launcher (exec:java) and the thread is not the
// launcher's; loading the class registers it for any thread.
public final class JdbcDriver {

    private static final String MYSQL = "com.mysql.cj.jdbc.Driver";

    private JdbcDriver() {
    }

    public static void register() throws StorageException {
        try {
            Class.forName(MYSQL);
            DriverManager.setLoginTimeout(5);
        } catch (ClassNotFoundException e) {
            throw new StorageException(StorageErrorCode.INTERNAL,
                    "The MySQL JDBC driver (" + MYSQL + ") is not on the classpath", e);
        }
    }
}
