package com.devlife.auth;

import java.util.EnumSet;
import java.util.Set;

// One role per user, never several. An administrator may do everything a student
// may, plus the platform.
public enum Role {
    ADMIN(EnumSet.allOf(Permission.class)),
    MODERATOR(EnumSet.of(
            Permission.LEARNING_USE,
            Permission.SYSTEM_AUTO_SYNC,
            Permission.DEVICE_VIEW_OWN,
            Permission.DEVICE_RENAME_OWN,
            Permission.DEVICE_VIEW_ALL,
            Permission.AUDIT_VIEW_OWN,
            Permission.AUDIT_VIEW_ALL,
            Permission.PLATFORM_VIEW,
            Permission.ANALYTICS_VIEW_ALL,
            Permission.USER_MANAGE)),
    STUDENT(EnumSet.of(
            Permission.LEARNING_USE,
            Permission.SYSTEM_AUTO_SYNC,
            Permission.DEVICE_VIEW_OWN,
            Permission.DEVICE_RENAME_OWN,
            Permission.AUDIT_VIEW_OWN));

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
