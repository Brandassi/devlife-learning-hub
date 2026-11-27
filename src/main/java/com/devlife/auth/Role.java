package com.devlife.auth;

import java.util.EnumSet;
import java.util.Set;

// One role per user, never several. What each role may do is decided here and checked by the server on every request
// (Principal.require); the browser only hides what the server would refuse.
//
//   STUDENT, MODERATOR  the learning experience, their own devices and their own audit: nothing about other people
//   MANAGER             the above, plus the executive panel (the progress and feedback of collaborators); no accounts,
//                       no platform
//   ADMIN               everything: accounts, the platform, every device, recovery and manual synchronization
public enum Role {
    ADMIN(EnumSet.allOf(Permission.class)),
    MANAGER(managerPermissions()),
    MODERATOR(learnerPermissions()),
    STUDENT(learnerPermissions());

    private final Set<Permission> permissions;

    Role(Set<Permission> permissions) {
        this.permissions = permissions;
    }

    private static EnumSet<Permission> learnerPermissions() {
        return EnumSet.of(
                Permission.LEARNING_USE,
                Permission.SYSTEM_AUTO_SYNC,
                Permission.DEVICE_VIEW_OWN,
                Permission.DEVICE_RENAME_OWN,
                Permission.AUDIT_VIEW_OWN);
    }

    private static EnumSet<Permission> managerPermissions() {
        EnumSet<Permission> permissions = learnerPermissions();

        permissions.add(Permission.LEADERSHIP_VIEW);

        return permissions;
    }

    public Set<Permission> permissions() {
        return permissions;
    }

    public boolean allows(Permission permission) {
        return permissions.contains(permission);
    }

    // A permission that only administrators hold.
    public static boolean administratorsOnly(Permission permission) {
        for (Role role : values()) {
            if (role != ADMIN && role.allows(permission)) {
                return false;
            }
        }

        return true;
    }
}
