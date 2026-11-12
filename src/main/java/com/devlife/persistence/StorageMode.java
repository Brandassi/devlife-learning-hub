package com.devlife.persistence;

import java.util.Locale;

// Where the learning data lives:
//   local   the browser only (the default; MySQL is never contacted)
//   mysql   MySQL is the store of record; the browser keeps a working copy
//   hybrid  written to both, read from MySQL first and from the browser as a fallback
// The browser decides how to read and write; the server only needs to know
// whether it must reach MySQL at all.
public enum StorageMode {
    LOCAL,
    MYSQL,
    HYBRID;

    public static StorageMode parse(String value) {
        if (value == null || value.isBlank()) {
            return LOCAL;
        }

        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException(
                    "storage.mode must be local, mysql or hybrid, not '" + value + "'");
        }
    }

    public String id() {
        return name().toLowerCase(Locale.ROOT);
    }

    public boolean usesMySql() {
        return this != LOCAL;
    }
}
