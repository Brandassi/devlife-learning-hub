import com.devlife.auth.AccountStatus;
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

// Starts the real StorageApiServer (the real HTTP layer and the real governance routes) with three people who need no
// account in a database, so the permission rules can be exercised over HTTP:
//
//   token "student-a" and "student-b"   two students       (ids aaaaaaaa-... and bbbbbbbb-...)
//   token "manager"                     a manager           (id cccccccc-...)
//
// The database is deliberately unreachable (mysql.port=1, set by the test): a request that gets past the permission check
// ends in "database unavailable", which is how the test tells "allowed" from "forbidden". Used by
// scripts/incidentGovernance.test.mjs; it is run as a source file: java -cp target/classes:<dependencies> GovernanceAccessProbe.java
public final class GovernanceAccessProbe {

    private static Principal principal(String id, String username, Role role) {
        LocalDateTime now = LocalDateTime.now();
        AuthUser user = new AuthUser(id, "Probe", username, username, "", username + "@example.test", role, AccountStatus.ACTIVE,
                null, now, now, null);

        return new Principal(user, "session-" + username, "device-" + username, now.plusHours(1));
    }

    public static void main(String[] args) throws Exception {
        Map<String, Principal> sessions = Map.of(
                "student-a", principal("aaaaaaaa-0000-4000-8000-000000000001", "student-a", Role.STUDENT),
                "student-b", principal("bbbbbbbb-0000-4000-8000-000000000002", "student-b", Role.STUDENT),
                "manager", principal("cccccccc-0000-4000-8000-000000000003", "manager", Role.MANAGER));
        StorageApiServer.Authenticator authenticator = token -> {
            Principal found = token == null ? null : sessions.get(token);

            if (found == null) {
                throw new StorageException(StorageErrorCode.UNAUTHENTICATED, "A sessão não é válida.");
            }

            return found;
        };

        StorageConfig config = StorageConfig.load(Path.of("probe-does-not-exist.properties"));
        StorageProvider provider = (StorageProvider) Proxy.newProxyInstance(StorageProvider.class.getClassLoader(),
                new Class<?>[] { StorageProvider.class }, (proxy, method, arguments) -> {
                    throw new UnsupportedOperationException(method.getName());
                });
        GovernanceStore governance = new GovernanceStore(config, new ConnectionPool(config));
        StorageApiServer server = new StorageApiServer(config, provider, authenticator, null, null, governance);

        server.start();
        System.out.println("READY " + config.apiPort());
        Thread.currentThread().join();
    }
}
