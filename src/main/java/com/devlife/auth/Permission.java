package com.devlife.auth;

// What a signed-in user may do. The server is the only place these are decided:
// the browser may hide a button, but every request is checked here.
//
// system:auto-sync is what the platform does on behalf of any signed-in learner
// (the browser and MySQL keeping each other up to date). admin:manual-sync is a
// person pushing or pulling on purpose, which is for administrators.
public enum Permission {
    LEARNING_USE("learning:use"),
    SYSTEM_AUTO_SYNC("system:auto-sync"),
    ADMIN_MANUAL_SYNC("admin:manual-sync"),
    SYNC_VIEW("sync:view"),
    DEVICE_VIEW_OWN("device:view-own"),
    DEVICE_RENAME_OWN("device:rename-own"),
    DEVICE_VIEW_ALL("device:view-all"),
    AUDIT_VIEW_OWN("audit:view-own"),
    AUDIT_VIEW_ALL("audit:view-all"),
    PLATFORM_VIEW("platform:view"),
    // The executive panel: the progress, the governance numbers and the feedback of collaborators. Not accounts.
    LEADERSHIP_VIEW("leadership:view"),
    ANALYTICS_VIEW_ALL("analytics:view-all"),
    RECOVERY_USE("recovery:use"),
    USER_MANAGE("user:manage"),
    USER_CREATE_ADMINISTRATOR("user:create-administrator");

    private final String id;

    Permission(String id) {
        this.id = id;
    }

    public String id() {
        return id;
    }
}
