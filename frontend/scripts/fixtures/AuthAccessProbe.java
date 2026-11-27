import com.devlife.auth.AccountStatus;
import com.devlife.auth.AuthService;
import com.devlife.auth.AuthStore;
import com.devlife.auth.AuthUser;
import com.devlife.auth.Principal;
import com.devlife.auth.Role;
import com.devlife.governance.GovernanceStore;
import com.devlife.persistence.ConnectionPool;
import com.devlife.persistence.StorageApiServer;
import com.devlife.persistence.StorageConfig;
import com.devlife.persistence.StorageErrorCode;
import com.devlife.persistence.StorageException;
import com.devlife.persistence.StorageProvider;

import java.lang.reflect.Proxy;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.Map;

// Starts the real StorageApiServer with the real AuthApi and AuthService (the real routes and the real permission rules)
// and four people who need no account in a database, so the role rules can be exercised over HTTP:
//
//   token "student"    a student    (id aaaaaaaa-...)
//   token "moderator"  a moderator  (id dddddddd-...)
//   token "manager"    a manager    (id cccccccc-...)
//   token "admin"      an administrator (id eeeeeeee-...)
//
// Only who the token belongs to is replaced; everything after it is the production code. The database is deliberately
// unreachable (mysql.port=1, set by the test): a request that gets past the permission check ends in "database
// unavailable" (503), which is how the test tells "allowed" from "forbidden" (403). Used by scripts/roleSecurity.test.mjs; it
// is run as a source file: java -cp target/classes:<dependencies> AuthAccessProbe.java
public final class AuthAccessProbe {

    private static Principal principal(String id, String username, Role role) {
        LocalDateTime now = LocalDateTime.now();
        AuthUser user = new AuthUser(id, "Probe", username, username, "", username + "@example.test", role, AccountStatus.ACTIVE,
                null, now, now, null);

        return new Principal(user, "session-" + username, "device-" + username, now.plusHours(1));
    }

    public static void main(String[] args) throws Exception {
        Map<String, Principal> sessions = Map.of(
                "student", principal("aaaaaaaa-0000-4000-8000-000000000001", "student", Role.STUDENT),
                "moderator", principal("dddddddd-0000-4000-8000-000000000004", "moderator", Role.MODERATOR),
                "manager", principal("cccccccc-0000-4000-8000-000000000003", "manager", Role.MANAGER),
                "admin", principal("eeeeeeee-0000-4000-8000-000000000005", "admin", Role.ADMIN));

        StorageConfig config = StorageConfig.load(Path.of("probe-does-not-exist.properties"));
        ConnectionPool pool = new ConnectionPool(config);
        AuthService auth = new AuthService(new AuthStore(config, pool), null) {
            @Override
            public Principal authenticate(String token) throws StorageException {
                Principal found = token == null ? null : sessions.get(token);

                if (found == null) {
                    throw new StorageException(StorageErrorCode.UNAUTHENTICATED, "A sessão não é válida.");
                }

                return found;
            }
        };
        StorageProvider provider = (StorageProvider) Proxy.newProxyInstance(StorageProvider.class.getClassLoader(),
                new Class<?>[] { StorageProvider.class }, (proxy, method, arguments) -> {
                    throw new UnsupportedOperationException(method.getName());
                });
        StorageApiServer server = new StorageApiServer(config, provider, auth, null, null, null, null,
                new GovernanceStore(config, pool));

        server.start();
        System.out.println("READY " + config.apiPort());
        Thread.currentThread().join();
    }
}
