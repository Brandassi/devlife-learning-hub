package com.devlife.auth;

import at.favre.lib.crypto.bcrypt.BCrypt;

import java.nio.charset.StandardCharsets;

// Passwords exist in memory only for as long as it takes to hash or compare
// them. What is stored is the BCrypt hash, with its own random salt.
public final class PasswordHasher {

    // A deliberate cost: about a quarter of a second per attempt on a laptop.
    static final int COST = 12;
    // BCrypt reads at most 72 bytes; a longer password would be silently cut.
    public static final int MAX_BYTES = 72;
    public static final int MIN_LENGTH = 8;

    // A valid hash of a password nobody knows, compared against when the user
    // does not exist, so that an unknown user costs the same time as a wrong password.
    private static final String DECOY = BCrypt.withDefaults().hashToString(COST, "decoy-not-a-password".toCharArray());

    private PasswordHasher() {
    }

    public static boolean acceptable(String password) {
        return password != null
                && password.length() >= MIN_LENGTH
                && password.getBytes(StandardCharsets.UTF_8).length <= MAX_BYTES;
    }

    public static String hash(String password) {
        return BCrypt.withDefaults().hashToString(COST, password.toCharArray());
    }

    public static boolean verify(String password, String hash) {
        if (password == null || password.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
            BCrypt.verifyer().verify("x".toCharArray(), DECOY);
            return false;
        }

        boolean matches = BCrypt.verifyer().verify(password.toCharArray(), hash == null ? DECOY : hash).verified;

        return hash != null && matches;
    }

    // Spends the time of a comparison without a real hash to compare against.
    public static void burn(String password) {
        verify(password, null);
    }
}
