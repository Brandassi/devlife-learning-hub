package com.devlife.auth;

// Accounts are never deleted: a user is disabled (cannot sign in, sessions end)
// or active again.
public enum AccountStatus {
    ACTIVE,
    DISABLED
}
