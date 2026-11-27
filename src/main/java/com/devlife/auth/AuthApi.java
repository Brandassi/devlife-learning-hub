package com.devlife.auth;

import com.devlife.persistence.StorageErrorCode;
import com.devlife.persistence.StorageException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.util.Map;

// The HTTP surface of the accounts, as plain requests and replies so it does not
// depend on the server that carries it (StorageApiServer).
//
//   GET   /api/auth/bootstrap           is the first administrator still to be created?
//   POST  /api/auth/bootstrap           creates it (only while there is none)
//   POST  /api/auth/login               {identifier, password, remember} -> a session
//   POST  /api/auth/register            a student account for oneself -> a session
//   GET   /api/auth/session             who the token belongs to
//   POST  /api/auth/logout              ends the session
//   GET   /api/users                    ADMIN   ?search=&role=&status=
//   POST  /api/users                    ADMIN   creates a student or an administrator
//   PATCH /api/users/{id}               ADMIN   updates
//   POST  /api/users/{id}/disable       ADMIN
//   POST  /api/users/{id}/activate      ADMIN
//   GET   /api/platform/summary|analytics|devices|roles|ownership    ADMIN
//
// A session token travels as "Authorization: Bearer <token>".
public final class AuthApi {

    public record Request(String method, String path, Map<String, String> query, JsonNode body, String token,
            String deviceId, String deviceName, String userAgent) {
    }

    public record Reply(int status, JsonNode body) {
    }

    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;

    private final AuthService auth;

    public AuthApi(AuthService auth) {
        this.auth = auth;
    }

    public static boolean handles(String path) {
        return path.startsWith("auth/") || path.equals("users") || path.startsWith("users/")
                || path.startsWith("platform/") || path.startsWith("manager/");
    }

    public Reply handle(Request request) throws StorageException {
        String[] parts = request.path().split("/");
        String method = request.method();

        return switch (parts[0]) {
            case "auth" -> authRoute(request, parts, method);
            case "users" -> usersRoute(request, parts, method);
            case "platform" -> platformRoute(request, parts, method);
            case "manager" -> managerRoute(request, parts, method);
            default -> throw notFound(request);
        };
    }

    private static StorageException notFound(Request request) {
        return new StorageException(StorageErrorCode.NOT_FOUND,
                "No such endpoint: " + request.method() + " /api/" + request.path());
    }

    private static Reply ok(JsonNode body) {
        return new Reply(200, body);
    }

    private static ObjectNode wrap(String field, JsonNode value) {
        ObjectNode body = JSON.objectNode();

        body.set(field, value);
        return body;
    }

    private Principal principal(Request request) throws StorageException {
        return auth.authenticate(request.token());
    }

    private Principal optionalPrincipal(Request request) {
        if (request.token() == null || request.token().isBlank()) {
            return null;
        }

        try {
            return auth.authenticate(request.token());
        } catch (StorageException e) {
            return null;
        }
    }

    private JsonNode bodyOf(Request request) throws StorageException {
        if (request.body() == null || !request.body().isObject()) {
            throw new StorageException(StorageErrorCode.INVALID_DATA, "O corpo da requisição deve ser um objeto JSON.");
        }

        return request.body();
    }

    // Public and per-session routes ------------------------------------------------------------

    private Reply authRoute(Request request, String[] parts, String method) throws StorageException {
        if (parts.length != 2) {
            throw notFound(request);
        }

        switch (parts[1] + " " + method) {
            case "bootstrap GET":
                return ok(JSON.objectNode().put("available", auth.bootstrapAvailable()));
            case "bootstrap POST":
                return new Reply(201, auth.bootstrap(bodyOf(request), request.deviceId(), request.deviceName(), request.userAgent()));
            case "login POST":
                return ok(auth.login(bodyOf(request), request.deviceId(), request.deviceName(), request.userAgent()));
            case "register POST":
                return new Reply(201, auth.register(optionalPrincipal(request), bodyOf(request), request.deviceId(),
                        request.deviceName(), request.userAgent()));
            case "session GET":
                return ok(auth.describe(principal(request)));
            case "logout POST":
                auth.logout(principal(request));
                return ok(JSON.objectNode().put("signedOut", true));
            default:
                throw notFound(request);
        }
    }

    // Administrators ------------------------------------------------------------------------------

    private Reply usersRoute(Request request, String[] parts, String method) throws StorageException {
        Principal actor = principal(request);

        if (parts.length == 1 && method.equals("GET")) {
            ArrayNode users = JSON.arrayNode();

            for (AuthUser user : auth.listUsers(actor, request.query().get("search"), request.query().get("role"),
                    request.query().get("status"))) {
                users.add(user.toJson());
            }

            return ok(wrap("users", users));
        }

        if (parts.length == 1 && method.equals("POST")) {
            return new Reply(201, wrap("user", auth.createUser(actor, bodyOf(request)).toJson()));
        }

        if (parts.length == 2 && (method.equals("PATCH") || method.equals("PUT"))) {
            return ok(wrap("user", auth.updateUser(actor, parts[1], bodyOf(request)).toJson()));
        }

        if (parts.length == 3 && method.equals("GET") && parts[2].equals("progress")) {
            return ok(auth.userProgress(actor, parts[1]));
        }

        if (parts.length == 2 && method.equals("DELETE")) {
            return ok(wrap("user", auth.deleteUser(actor, parts[1]).toJson()));
        }

        if (parts.length == 3 && method.equals("POST") && parts[2].equals("delete")) {
            return ok(wrap("user", auth.deleteUser(actor, parts[1]).toJson()));
        }

        if (parts.length == 3 && method.equals("POST") && parts[2].equals("disable")) {
            return ok(wrap("user", auth.setStatus(actor, parts[1], AccountStatus.DISABLED).toJson()));
        }

        if (parts.length == 3 && method.equals("POST") && parts[2].equals("activate")) {
            return ok(wrap("user", auth.setStatus(actor, parts[1], AccountStatus.ACTIVE).toJson()));
        }

        throw notFound(request);
    }

    private Reply platformRoute(Request request, String[] parts, String method) throws StorageException {
        Principal actor = principal(request);

        if (parts.length != 2 || !method.equals("GET")) {
            throw notFound(request);
        }

        return switch (parts[1]) {
            case "summary" -> ok(auth.summary(actor));
            case "analytics" -> ok(auth.analytics(actor));
            case "devices" -> ok(wrap("devices", auth.devices(actor)));
            case "roles" -> ok(auth.roles(actor));
            case "ownership" -> ok(auth.ownership(actor));
            default -> throw notFound(request);
        };
    }

    private Reply managerRoute(Request request, String[] parts, String method) throws StorageException {
        Principal actor = principal(request);

        if (parts.length == 2 && parts[1].equals("students") && method.equals("GET")) {
            ArrayNode users = JSON.arrayNode();

            for (AuthUser user : auth.listCollaborators(actor)) {
                users.add(user.toJson());
            }

            return ok(wrap("users", users));
        }

        if (parts.length == 3 && parts[1].equals("feedback") && method.equals("GET")) {
            return ok(auth.getManagerFeedback(actor, parts[2]));
        }

        if (parts.length == 4 && parts[1].equals("feedback") && parts[3].equals("history") && method.equals("GET")) {
            return ok(auth.getManagerFeedbackHistory(actor, parts[2]));
        }

        if (parts.length == 4 && parts[1].equals("feedback") && parts[3].equals("ack") && method.equals("POST")) {
            return ok(auth.acknowledgeManagerFeedback(actor, parts[2]));
        }

        if (parts.length == 4 && parts[1].equals("feedback") && parts[3].equals("reply") && method.equals("POST")) {
            return ok(auth.replyManagerFeedback(actor, parts[2], bodyOf(request)));
        }

        if (parts.length == 4 && parts[1].equals("feedback") && parts[3].equals("status")
                && (method.equals("PATCH") || method.equals("POST") || method.equals("PUT"))) {
            return ok(auth.updateManagerFeedbackStatus(actor, parts[2], bodyOf(request)));
        }

        if (parts.length == 2 && parts[1].equals("feedback") && method.equals("POST")) {
            return ok(auth.saveManagerFeedback(actor, bodyOf(request)));
        }

        throw notFound(request);
    }
}
