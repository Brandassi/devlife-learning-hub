package com.devlife.auth;

import com.devlife.persistence.StorageErrorCode;
import com.devlife.persistence.StorageException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

// The rules of the platform's accounts. The server is the source of truth: the
// browser holds a session token and nothing else, and every request that needs
// a user or a permission is checked here.
//
//   authentication  a password, compared against its BCrypt hash, opens a session
//   session         a random token (only its SHA-256 is stored), ending on its own
//   authorization   the role of the user the token belongs to, read on every request
//   bootstrap       the first administrator, once; after that only an administrator
//                   creates administrators
public class AuthService {

    // The administrator the platform starts with. Their password is chosen by
    // them when they create the account; it is not in the code or in any file.
    public static final String BOOTSTRAP_FIRST_NAME = "Gustavo";
    public static final String BOOTSTRAP_LAST_NAME = "Silva Brandassi dos Santos";
    public static final String BOOTSTRAP_USERNAME = "gustavo";

    static final Duration SESSION_TTL = Duration.ofHours(12);
    static final Duration REMEMBERED_TTL = Duration.ofDays(30);
    private static final Duration TOUCH_EVERY = Duration.ofMinutes(1);
    private static final int MAX_FAILURES = 5;
    private static final Duration LOCKOUT = Duration.ofMinutes(1);

    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;

    private final AuthStore store;
    private final PlatformStats stats;
    private final OwnershipStore ownership;
    private final SecureRandom random = new SecureRandom();
    private final Map<String, Failures> failures = new ConcurrentHashMap<>();

    private record Failures(int count, LocalDateTime lockedUntil) {
    }

    public AuthService(AuthStore store, OwnershipStore ownership) {
        this.store = store;
        this.stats = new PlatformStats(store);
        this.ownership = ownership;
    }

    // Tokens -----------------------------------------------------------------------------

    private String newToken() {
        byte[] bytes = new byte[32];

        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String hashToken(String token) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private ObjectNode openSession(AuthUser user, boolean remember, String deviceId, String deviceName,
            String userAgent) throws StorageException {
        String token = newToken();
        LocalDateTime expires = AuthStore.now().plus(remember ? REMEMBERED_TTL : SESSION_TTL);
        String id = store.createSession(hashToken(token), user.id(), clip(deviceId, 64), clip(deviceName, 80),
                clip(userAgent, 255), remember, expires);

        store.touchLogin(user.id());
        store.purgeOldSessions();

        ObjectNode body = JSON.objectNode();

        body.put("token", token);
        body.put("sessionId", id);
        body.put("expiresAt", AuthUser.iso(expires));
        body.put("remember", remember);
        body.set("user", user.toJson());
        body.set("permissions", permissions(user.role()));
        return body;
    }

    private static String clip(String value, int max) {
        return value == null || value.isBlank() ? null : value.length() > max ? value.substring(0, max) : value;
    }

    private static ArrayNode permissions(Role role) {
        ArrayNode list = JSON.arrayNode();

        for (Permission permission : Permission.values()) {
            if (role.allows(permission)) {
                list.add(permission.id());
            }
        }

        return list;
    }

    // Who is asking ------------------------------------------------------------------------

    // The principal a session token proves, or the reason there is none.
    public Principal authenticate(String token) throws StorageException {
        if (token == null || token.isBlank()) {
            throw new StorageException(StorageErrorCode.UNAUTHENTICATED, "É preciso entrar para continuar.");
        }

        Optional<AuthStore.SessionRecord> found = store.findSession(hashToken(token.trim()));

        if (found.isEmpty()) {
            throw new StorageException(StorageErrorCode.UNAUTHENTICATED, "A sessão não é válida.");
        }

        AuthStore.SessionRecord session = found.get();

        if (session.revokedAt() != null || !session.expiresAt().isAfter(AuthStore.now())) {
            throw new StorageException(StorageErrorCode.SESSION_EXPIRED, "Sua sessão terminou. Entre novamente.");
        }

        if (!session.user().active()) {
            throw new StorageException(StorageErrorCode.ACCOUNT_DISABLED, "Esta conta está desativada.");
        }

        if (session.lastSeenAt().isBefore(AuthStore.now().minus(TOUCH_EVERY))) {
            store.touchSession(session.id());
        }

        return new Principal(session.user(), session.id(), session.deviceId(), session.expiresAt());
    }

    public static void require(Principal principal, Permission permission) throws StorageException {
        if (principal == null) {
            throw new StorageException(StorageErrorCode.UNAUTHENTICATED, "É preciso entrar para continuar.");
        }

        principal.require(permission);
    }

    public ObjectNode describe(Principal principal) {
        ObjectNode body = JSON.objectNode();

        body.put("sessionId", principal.sessionId());
        body.put("deviceId", principal.deviceId());
        body.put("expiresAt", AuthUser.iso(principal.expiresAt()));
        body.set("user", principal.user().toJson());
        body.set("permissions", permissions(principal.user().role()));
        return body;
    }

    // Signing in and out --------------------------------------------------------------------

    public ObjectNode login(JsonNode body, String deviceId, String deviceName, String userAgent) throws StorageException {
        String identifier = Optional.ofNullable(Fields.text(body, "identifier")).orElse("").trim().toLowerCase(Locale.ROOT);
        String password = Fields.text(body, "password");

        if (identifier.isEmpty() || password == null || password.isEmpty()) {
            throw Fields.invalid("identifier", "Informe seu usuário ou e-mail e a senha.");
        }

        checkNotLocked(identifier);

        Optional<AuthStore.Credentials> found = store.findByIdentifier(identifier);
        boolean matches = found.isPresent()
                ? PasswordHasher.verify(password, found.get().passwordHash())
                : burn(password);

        if (!matches) {
            recordFailure(identifier);
            throw new StorageException(StorageErrorCode.LOGIN_FAILED, "Usuário ou senha incorretos.");
        }

        AuthUser user = found.get().user();

        if (!user.active()) {
            throw new StorageException(StorageErrorCode.ACCOUNT_DISABLED,
                    "Esta conta está desativada. Fale com um administrador.");
        }

        failures.remove(identifier);
        return openSession(user, Fields.flag(body, "remember"), deviceId, deviceName, userAgent);
    }

    private static boolean burn(String password) {
        PasswordHasher.burn(password);
        return false;
    }

    private void checkNotLocked(String identifier) throws StorageException {
        Failures known = failures.get(identifier);

        if (known != null && known.lockedUntil() != null && known.lockedUntil().isAfter(AuthStore.now())) {
            throw new StorageException(StorageErrorCode.TOO_MANY_ATTEMPTS,
                    "Muitas tentativas. Aguarde um minuto e tente de novo.");
        }
    }

    private void recordFailure(String identifier) {
        if (failures.size() > 10_000) {
            failures.clear();
        }

        failures.merge(identifier, new Failures(1, null), (old, ignored) -> {
            int count = old.lockedUntil() != null && old.lockedUntil().isBefore(AuthStore.now()) ? 1 : old.count() + 1;

            return new Failures(count, count >= MAX_FAILURES ? AuthStore.now().plus(LOCKOUT) : null);
        });
    }

    public void logout(Principal principal) throws StorageException {
        store.revokeSession(principal.sessionId());
    }

    // Accounts: public ---------------------------------------------------------------------

    public boolean bootstrapAvailable() throws StorageException {
        return store.countAdministrators() == 0;
    }

    public ObjectNode register(Principal actor, JsonNode body, String deviceId, String deviceName, String userAgent)
            throws StorageException {
        String username = Fields.username(body);

        if (username.equals(BOOTSTRAP_USERNAME)) {
            throw Fields.invalid("username", "Este nome de usuário é reservado.");
        }

        AuthUser user = store.insert(newUser(body, username, publicRegistrationRole(body), actor == null ? null : actor.user().id()));

        return openSession(user, false, deviceId, deviceName, userAgent);
    }

    // The open sign-up has one outcome: a student. Whatever role the client sends is ignored; MANAGER and ADMIN are only
    // given by an administrator, through the administrative endpoints (createUser / updateUser).
    public static Role publicRegistrationRole(JsonNode body) {
        return Role.STUDENT;
    }

    // Roles that carry authority over other people. Only an administrator may hand them out, take them away, or act on
    // the accounts that hold them (otherwise resetting an administrator's password would be a way around the rule).
    public static boolean isPrivileged(Role role) {
        return role == Role.ADMIN || role == Role.MANAGER;
    }

    public static void checkRoleAssignment(Principal actor, Role requested) throws StorageException {
        if (isPrivileged(requested) && (actor == null || actor.user().role() != Role.ADMIN)) {
            throw new StorageException(StorageErrorCode.FORBIDDEN,
                    "Somente um administrador pode atribuir os papéis MANAGER ou ADMIN.");
        }
    }

    public static void checkCanActOn(Principal actor, AuthUser target) throws StorageException {
        boolean self = actor != null && actor.user().id().equals(target.id());

        if (!self && isPrivileged(target.role()) && (actor == null || actor.user().role() != Role.ADMIN)) {
            throw new StorageException(StorageErrorCode.FORBIDDEN,
                    "Somente um administrador pode alterar contas de administradores ou gestores.");
        }
    }

    public ObjectNode register(JsonNode body, String deviceId, String deviceName, String userAgent) throws StorageException {
        return register(null, body, deviceId, deviceName, userAgent);
    }

    // The first administrator, only while there is none. The name and username are
    // fixed; the person chooses their e-mail, phone and password.
    public ObjectNode bootstrap(JsonNode body, String deviceId, String deviceName, String userAgent) throws StorageException {
        if (!bootstrapAvailable()) {
            throw new StorageException(StorageErrorCode.BOOTSTRAP_UNAVAILABLE,
                    "O administrador inicial já foi criado.");
        }

        AuthStore.NewUser user = new AuthStore.NewUser(
                BOOTSTRAP_FIRST_NAME,
                BOOTSTRAP_LAST_NAME,
                BOOTSTRAP_USERNAME,
                Fields.phone(body),
                Fields.email(body),
                PasswordHasher.hash(Fields.password(body, "password", BOOTSTRAP_USERNAME)),
                Role.ADMIN,
                null);
        AuthUser created = store.insertBootstrap(user).orElseThrow(() -> new StorageException(
                StorageErrorCode.BOOTSTRAP_UNAVAILABLE, "O administrador inicial já foi criado."));

        return openSession(created, false, deviceId, deviceName, userAgent);
    }

    private AuthStore.NewUser newUser(JsonNode body, String username, Role role, String createdBy)
            throws StorageException {
        return new AuthStore.NewUser(
                Fields.name(body, "firstName", "O nome", 80),
                Fields.name(body, "lastName", "O sobrenome", 120),
                username,
                Fields.phone(body),
                Fields.email(body),
                PasswordHasher.hash(confirmed(body, username)),
                role,
                createdBy);
    }

    // When the request carries a confirmation, it must match.
    private static String confirmed(JsonNode body, String username) throws StorageException {
        String password = Fields.password(body, "password", username);
        String confirmation = Fields.text(body, "confirmPassword");

        if (confirmation != null && !confirmation.equals(password)) {
            throw Fields.invalid("confirmPassword", "As senhas não são iguais.");
        }

        return password;
    }

    // Accounts: administrators ---------------------------------------------------------------

    public List<AuthUser> listUsers(Principal actor, String text, String role, String status) throws StorageException {
        require(actor, Permission.USER_MANAGE);

        Role wantedRole = role == null || role.isBlank() ? null : Role.valueOf(role.toUpperCase(Locale.ROOT));
        AccountStatus wantedStatus =
                status == null || status.isBlank() ? null : AccountStatus.valueOf(status.toUpperCase(Locale.ROOT));

        return store.search(text, wantedRole, wantedStatus);
    }

    // The people whose progress the leadership follows: a read-only list for the executive panel, not account
    // management (that is listUsers, for administrators).
    public List<AuthUser> listCollaborators(Principal actor) throws StorageException {
        require(actor, Permission.LEADERSHIP_VIEW);

        return store.search(null, null, null);
    }

    public AuthUser createUser(Principal actor, JsonNode body) throws StorageException {
        require(actor, Permission.USER_MANAGE);

        Role role = body != null && body.has("role") ? Fields.role(body) : Role.STUDENT;

        checkRoleAssignment(actor, role);

        return store.insert(newUser(body, Fields.username(body), role, actor.user().id()));
    }

    public AuthUser updateUser(Principal actor, String id, JsonNode body) throws StorageException {
        require(actor, Permission.USER_MANAGE);

        AuthUser target = store.findById(id)
                .orElseThrow(() -> new StorageException(StorageErrorCode.NOT_FOUND, "Usuário não encontrado."));
        Role role = null;

        checkCanActOn(actor, target);

        if (body.has("role")) {
            Role requested = Fields.role(body);

            if (requested != target.role()) {
                checkRoleAssignment(actor, requested);
                checkRoleAssignment(actor, target.role());
                role = requested;
            }
        }

            String password = null;

        if (body.has("password")) {
            String rawPassword = Fields.text(body, "password");
            if (rawPassword != null && !rawPassword.isBlank()) {
                password = Fields.password(body, "password", target.username());
                String confirmPassword = Fields.text(body, "confirmPassword");
                if (confirmPassword == null || !confirmPassword.equals(password)) {
                    throw Fields.invalid("confirmPassword", "Confirme a nova senha antes de salvar.");
                }
            }
        }

        boolean selfUpdate = id.equals(actor.user().id());

        return store.modify(id, new AuthStore.Modification(
                body.has("firstName") ? Fields.name(body, "firstName", "O nome", 80) : null,
                body.has("lastName") ? Fields.name(body, "lastName", "O sobrenome", 120) : null,
                body.has("phone") ? Fields.phone(body) : null,
                body.has("email") ? Fields.email(body) : null,
                role,
                null,
                password == null ? null : PasswordHasher.hash(password),
                !selfUpdate));
    }

    public AuthUser setStatus(Principal actor, String id, AccountStatus status) throws StorageException {
        require(actor, Permission.USER_MANAGE);

        if (status == AccountStatus.DISABLED && id.equals(actor.user().id())) {
            throw new StorageException(StorageErrorCode.CONFLICT, "Você não pode desativar a sua própria conta.");
        }

        guardTarget(actor, id);

        return store.modify(id, new AuthStore.Modification(null, null, null, null, null, status, null));
    }

    public AuthUser deleteUser(Principal actor, String id) throws StorageException {
        require(actor, Permission.USER_MANAGE);

        if (id.equals(actor.user().id())) {
            throw new StorageException(StorageErrorCode.CONFLICT, "Você não pode excluir a sua própria conta.");
        }

        guardTarget(actor, id);

        return store.delete(id);
    }

    private void guardTarget(Principal actor, String id) throws StorageException {
        Optional<AuthUser> target = store.findById(id);

        if (target.isPresent()) {
            checkCanActOn(actor, target.get());
        }
    }

    // The platform ----------------------------------------------------------------------------

    public ObjectNode summary(Principal actor) throws StorageException {
        require(actor, Permission.PLATFORM_VIEW);
        return stats.summary();
    }

    public ObjectNode userProgress(Principal actor, String userId) throws StorageException {
        requireSelfOrLeadership(actor, userId);
        return stats.userProgress(userId);
    }

    // A person's own direcionamento is theirs to read; anybody else's is for the leadership (LEADERSHIP_VIEW).
    private static void requireSelfOrLeadership(Principal actor, String studentId) throws StorageException {
        require(actor, Permission.LEARNING_USE);

        if (!actor.user().id().equals(studentId)) {
            require(actor, Permission.LEADERSHIP_VIEW);
        }
    }

    // Only the person the feedback was written for answers it.
    private void requireFeedbackOwner(Principal actor, String feedbackId) throws StorageException {
        require(actor, Permission.LEARNING_USE);

        AuthStore.ManagerFeedback feedback = store.findFeedbackById(feedbackId)
                .orElseThrow(() -> new StorageException(StorageErrorCode.NOT_FOUND, "Direcionamento não encontrado."));

        if (!actor.user().id().equals(feedback.studentId())) {
            throw new StorageException(StorageErrorCode.FORBIDDEN, "Este direcionamento é de outra pessoa.");
        }
    }

    public ObjectNode getManagerFeedback(Principal actor, String studentId) throws StorageException {
        requireSelfOrLeadership(actor, studentId);
        ObjectNode body = JSON.objectNode();
        Optional<AuthStore.ManagerFeedback> found = store.findActiveFeedback(studentId);
        if (found.isPresent()) {
            body.set("feedback", found.get().toJson());
        } else {
            body.putNull("feedback");
        }
        return body;
    }

    public ObjectNode saveManagerFeedback(Principal actor, JsonNode body) throws StorageException {
        require(actor, Permission.LEADERSHIP_VIEW);

        String studentId = Fields.text(body, "studentId");
        if (studentId == null || studentId.isBlank()) {
            throw Fields.invalid("studentId", "Informe o colaborador para salvar o direcionamento.");
        }

        String goal = Fields.name(body, "goal", "A meta da sprint", 255);
        String notes = Optional.ofNullable(Fields.text(body, "notes")).orElse("").trim();
        String sprintTag = Optional.ofNullable(Fields.text(body, "sprintTag")).orElse("").trim();
        if (sprintTag.length() > 64) {
            sprintTag = sprintTag.substring(0, 64);
        }

        AuthStore.ManagerFeedback saved = store.saveFeedback(
                studentId.trim(),
                actor.user().id(),
                goal,
                notes,
                sprintTag);

        ObjectNode result = JSON.objectNode();
        result.set("feedback", saved.toJson());
        return result;
    }

    public ObjectNode getManagerFeedbackHistory(Principal actor, String studentId) throws StorageException {
        requireSelfOrLeadership(actor, studentId);
        ObjectNode body = JSON.objectNode();
        ArrayNode history = body.putArray("history");
        for (AuthStore.ManagerFeedback item : store.listFeedbackHistory(studentId)) {
            history.add(item.toJson());
        }
        return body;
    }

    public ObjectNode acknowledgeManagerFeedback(Principal actor, String feedbackId) throws StorageException {
        requireFeedbackOwner(actor, feedbackId);
        AuthStore.ManagerFeedback updated = store.acknowledgeFeedback(feedbackId);
        ObjectNode body = JSON.objectNode();
        body.set("feedback", updated.toJson());
        return body;
    }

    public ObjectNode replyManagerFeedback(Principal actor, String feedbackId, JsonNode body) throws StorageException {
        requireFeedbackOwner(actor, feedbackId);
        String reply = Fields.name(body, "reply", "A resposta ou dúvida", 2000);
        AuthStore.ManagerFeedback updated = store.replyToFeedback(feedbackId, reply);
        ObjectNode result = JSON.objectNode();
        result.set("feedback", updated.toJson());
        return result;
    }

    public ObjectNode updateManagerFeedbackStatus(Principal actor, String feedbackId, JsonNode body) throws StorageException {
        require(actor, Permission.LEADERSHIP_VIEW);
        String status = Fields.name(body, "status", "O status", 32);
        AuthStore.ManagerFeedback updated = store.setFeedbackStatus(feedbackId, status);
        ObjectNode result = JSON.objectNode();
        result.set("feedback", updated.toJson());
        return result;
    }

    public ObjectNode analytics(Principal actor) throws StorageException {
        require(actor, Permission.ANALYTICS_VIEW_ALL);
        return stats.analytics();
    }

    public ArrayNode devices(Principal actor) throws StorageException {
        require(actor, Permission.DEVICE_VIEW_ALL);
        return stats.devices();
    }

    // Who owns what: counts and metadata for administrators, never anybody's learning data.
    public ObjectNode ownership(Principal actor) throws StorageException {
        require(actor, Permission.USER_CREATE_ADMINISTRATOR);
        return ownership.ownership();
    }

    // What each role may do, as the server decides it: the Roles page reads this.
    public ObjectNode roles(Principal actor) throws StorageException {
        require(actor, Permission.USER_CREATE_ADMINISTRATOR);

        ObjectNode body = JSON.objectNode();
        ArrayNode all = body.putArray("permissions");

        for (Permission permission : Permission.values()) {
            all.add(permission.id());
        }

        ObjectNode roles = body.putObject("roles");

        for (Role role : Role.values()) {
            roles.set(role.name(), permissions(role));
        }

        return body;
    }
}
