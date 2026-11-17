package com.devlife.auth;

import com.devlife.persistence.StorageErrorCode;
import com.devlife.persistence.StorageException;
import com.fasterxml.jackson.databind.JsonNode;

import java.util.Locale;
import java.util.regex.Pattern;

// Reads and validates the fields of a request. A failure names the field, so the
// form can point at it; the messages are the ones the person reads.
final class Fields {

    private static final Pattern USERNAME = Pattern.compile("^[a-z0-9][a-z0-9._-]{2,31}$");
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$");
    private static final Pattern PHONE = Pattern.compile("^[0-9+()\\-.\\s]{8,20}$");

    private Fields() {
    }

    static StorageException invalid(String field, String message) {
        return new StorageException(StorageErrorCode.VALIDATION_FAILED, message, field);
    }

    static String text(JsonNode body, String field) {
        JsonNode node = body == null ? null : body.get(field);

        return node != null && node.isTextual() ? node.asText() : null;
    }

    static boolean flag(JsonNode body, String field) {
        JsonNode node = body == null ? null : body.get(field);

        return node != null && node.asBoolean(false);
    }

    static String name(JsonNode body, String field, String label, int max) throws StorageException {
        String value = text(body, field);

        if (value == null || value.isBlank()) {
            throw invalid(field, label + " é obrigatório.");
        }

        String trimmed = value.trim().replaceAll("\\s+", " ");

        if (trimmed.length() > max) {
            throw invalid(field, label + " deve ter até " + max + " caracteres.");
        }

        return trimmed;
    }

    static String username(JsonNode body) throws StorageException {
        String value = text(body, "username");

        if (value == null || !USERNAME.matcher(value.trim().toLowerCase(Locale.ROOT)).matches()) {
            throw invalid("username", "Use de 3 a 32 caracteres: letras, números, ponto, hífen ou sublinhado.");
        }

        return value.trim().toLowerCase(Locale.ROOT);
    }

    static String email(JsonNode body) throws StorageException {
        String value = text(body, "email");

        if (value == null || value.trim().length() > 190 || !EMAIL.matcher(value.trim()).matches()) {
            throw invalid("email", "Informe um e-mail válido.");
        }

        return value.trim().toLowerCase(Locale.ROOT);
    }

    static String phone(JsonNode body) throws StorageException {
        String value = text(body, "phone");

        if (value == null || !PHONE.matcher(value.trim()).matches()) {
            throw invalid("phone", "Informe um telefone válido, com DDD.");
        }

        return value.trim();
    }

    static String password(JsonNode body, String field, String username) throws StorageException {
        String value = text(body, field);

        if (value == null || value.length() < PasswordHasher.MIN_LENGTH) {
            throw invalid(field, "A senha deve ter pelo menos " + PasswordHasher.MIN_LENGTH + " caracteres.");
        }

        if (!PasswordHasher.acceptable(value)) {
            throw invalid(field, "A senha é longa demais (no máximo " + PasswordHasher.MAX_BYTES + " bytes).");
        }

        if (username != null && value.equalsIgnoreCase(username)) {
            throw invalid(field, "A senha não pode ser igual ao nome de usuário.");
        }

        return value;
    }

    static Role role(JsonNode body) throws StorageException {
        String value = text(body, "role");

        try {
            return Role.valueOf(String.valueOf(value));
        } catch (IllegalArgumentException e) {
            throw invalid("role", "O papel deve ser ADMIN, MANAGER, MODERATOR ou STUDENT.");
        }
    }
}
