package com.devlife.auth;

import java.util.EnumSet;
import java.util.Set;

// One role per user, never several. An administrator may do everything a student
// may, plus the platform.
public enum Role {
    ADMIN(EnumSet.allOf(Permission.class)),
    MANAGER(EnumSet.allOf(Permission.class)),
    MODERATOR(EnumSet.allOf(Permission.class)),
    STUDENT(EnumSet.allOf(Permission.class));

    private final Set<Permission> permissions;

    Role(Set<Permission> permissions) {
        this.permissions = permissions;
    }

    public Set<Permission> permissions() {
        return permissions;
    }

    public boolean allows(Permission permission) {
        return permissions.contains(permission);
    }
}
