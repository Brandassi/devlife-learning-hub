package com.devlife.auth;

import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;

// An account as the rest of the platform sees it. The password hash is not part
// of it: it never leaves AuthStore except to be compared by PasswordHasher.
public record AuthUser(
        String id,
        String firstName,
        String lastName,
        String username,
        String phone,
        String email,
        Role role,
        AccountStatus status,
        String createdBy,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        LocalDateTime lastLoginAt) {

    // Moments always travel as UTC with milliseconds, the way JavaScript writes them.
    private static final DateTimeFormatter ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");

    public static String iso(LocalDateTime moment) {
        return moment == null ? null : ISO.format(moment.atOffset(ZoneOffset.UTC));
    }

    public boolean active() {
        return status == AccountStatus.ACTIVE;
    }

    public ObjectNode toJson() {
        ObjectNode node = JsonNodeFactory.instance.objectNode();

        node.put("id", id);
        node.put("firstName", firstName);
        node.put("lastName", lastName);
        node.put("username", username);
        node.put("phone", phone);
        node.put("email", email);
        node.put("role", role.name());
        node.put("status", status.name());
        node.put("createdBy", createdBy);
        node.put("createdAt", iso(createdAt));
        node.put("updatedAt", iso(updatedAt));
        node.put("lastLoginAt", iso(lastLoginAt));
        return node;
    }
}
