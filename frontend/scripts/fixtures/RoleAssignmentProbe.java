import com.devlife.auth.AccountStatus;
import com.devlife.auth.AuthService;
import com.devlife.auth.AuthUser;
import com.devlife.auth.Permission;
import com.devlife.auth.Principal;
import com.devlife.auth.Role;
import com.devlife.persistence.StorageErrorCode;
import com.devlife.persistence.StorageException;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

// Exercises the role rules of AuthService that need no database: what the open sign-up may produce and who may hand out or
// touch the MANAGER and ADMIN roles. Prints "PASS <name>" or "FAIL <name>" per rule and exits 1 if any failed. Used by
// scripts/roleSecurity.test.mjs; it is run as a source file: java -cp target/classes:<dependencies> RoleAssignmentProbe.java
public final class RoleAssignmentProbe {

    private static final List<String> failures = new ArrayList<>();

    private static AuthUser user(String id, Role role) {
        LocalDateTime now = LocalDateTime.now();

        return new AuthUser(id, "Probe", id, id, "", id + "@example.test", role, AccountStatus.ACTIVE, null, now, now, null);
    }

    private static Principal principal(String id, Role role) {
        LocalDateTime now = LocalDateTime.now();

        return new Principal(user(id, role), "session-" + id, "device-" + id, now.plusHours(1));
    }

    private static void check(String name, boolean condition) {
        System.out.println((condition ? "PASS " : "FAIL ") + name);

        if (!condition) {
            failures.add(name);
        }
    }

    private static boolean forbidden(ThrowingAction action) {
        try {
            action.run();
            return false;
        } catch (StorageException e) {
            return e.code() == StorageErrorCode.FORBIDDEN;
        }
    }

    private static boolean allowed(ThrowingAction action) {
        try {
            action.run();
            return true;
        } catch (StorageException e) {
            return false;
        }
    }

    private interface ThrowingAction {
        void run() throws StorageException;
    }

    public static void main(String[] args) throws Exception {
        ObjectMapper json = new ObjectMapper();
        Principal admin = principal("admin", Role.ADMIN);
        Principal manager = principal("manager", Role.MANAGER);
        Principal student = principal("student", Role.STUDENT);

        for (String sent : new String[] { "ADMIN", "MANAGER", "MODERATOR", "STUDENT", "admin", "nonsense" }) {
            check("open sign-up sending role " + sent + " becomes STUDENT",
                    AuthService.publicRegistrationRole(json.readTree("{\"role\":\"" + sent + "\"}")) == Role.STUDENT);
        }

        check("open sign-up with no role becomes STUDENT", AuthService.publicRegistrationRole(json.readTree("{}")) == Role.STUDENT);
        check("open sign-up with no body becomes STUDENT", AuthService.publicRegistrationRole(null) == Role.STUDENT);

        check("an administrator may assign ADMIN", allowed(() -> AuthService.checkRoleAssignment(admin, Role.ADMIN)));
        check("an administrator may assign MANAGER", allowed(() -> AuthService.checkRoleAssignment(admin, Role.MANAGER)));
        check("a manager may not assign ADMIN", forbidden(() -> AuthService.checkRoleAssignment(manager, Role.ADMIN)));
        check("a manager may not assign MANAGER", forbidden(() -> AuthService.checkRoleAssignment(manager, Role.MANAGER)));
        check("a student may not assign ADMIN", forbidden(() -> AuthService.checkRoleAssignment(student, Role.ADMIN)));
        check("a student may not assign MANAGER", forbidden(() -> AuthService.checkRoleAssignment(student, Role.MANAGER)));
        check("nobody signed in may not assign ADMIN", forbidden(() -> AuthService.checkRoleAssignment(null, Role.ADMIN)));
        check("a student may be created by anyone signed in", allowed(() -> AuthService.checkRoleAssignment(student, Role.STUDENT)));
        check("a moderator may be created by anyone signed in", allowed(() -> AuthService.checkRoleAssignment(manager, Role.MODERATOR)));

        check("an administrator may act on an administrator", allowed(() -> AuthService.checkCanActOn(admin, user("other-admin", Role.ADMIN))));
        check("a manager may not act on an administrator", forbidden(() -> AuthService.checkCanActOn(manager, user("other-admin", Role.ADMIN))));
        check("a student may not act on a manager", forbidden(() -> AuthService.checkCanActOn(student, user("manager", Role.MANAGER))));
        check("a student may edit their own account", allowed(() -> AuthService.checkCanActOn(student, user("student", Role.STUDENT))));
        check("a manager may edit their own account", allowed(() -> AuthService.checkCanActOn(manager, user("manager", Role.MANAGER))));
        check("a manager may act on a student", allowed(() -> AuthService.checkCanActOn(manager, user("someone", Role.STUDENT))));

        Permission[] administrative = { Permission.USER_MANAGE, Permission.USER_CREATE_ADMINISTRATOR, Permission.PLATFORM_VIEW,
                Permission.DEVICE_VIEW_ALL, Permission.AUDIT_VIEW_ALL, Permission.ANALYTICS_VIEW_ALL, Permission.SYNC_VIEW,
                Permission.RECOVERY_USE, Permission.ADMIN_MANUAL_SYNC };

        for (Role role : new Role[] { Role.STUDENT, Role.MODERATOR, Role.MANAGER }) {
            boolean none = true;

            for (Permission permission : administrative) {
                none &= !role.allows(permission);
            }

            check(role + " holds no administrative permission", none);
        }

        for (Role role : new Role[] { Role.STUDENT, Role.MODERATOR }) {
            check(role + " holds the learning permissions only", role.permissions().equals(
                    java.util.EnumSet.of(Permission.LEARNING_USE, Permission.SYSTEM_AUTO_SYNC, Permission.DEVICE_VIEW_OWN,
                            Permission.DEVICE_RENAME_OWN, Permission.AUDIT_VIEW_OWN)));
        }

        check("MANAGER holds the executive panel", Role.MANAGER.allows(Permission.LEADERSHIP_VIEW)
                && !Role.MANAGER.allows(Permission.USER_MANAGE));
        check("STUDENT does not hold the executive panel", !Role.STUDENT.allows(Permission.LEADERSHIP_VIEW));
        check("ADMIN holds every permission", Role.ADMIN.permissions().size() == Permission.values().length);
        check("Principal.can follows the role", !principal("s", Role.STUDENT).can(Permission.USER_MANAGE)
                && principal("a", Role.ADMIN).can(Permission.USER_MANAGE));
        check("Principal.require refuses a student with FORBIDDEN and the administrators message",
                forbidden(() -> principal("s", Role.STUDENT).require(Permission.USER_MANAGE)));
        check("Principal.require lets an administrator through", allowed(() -> principal("a", Role.ADMIN).require(Permission.USER_MANAGE)));

        if (!failures.isEmpty()) {
            System.exit(1);
        }
    }
}
