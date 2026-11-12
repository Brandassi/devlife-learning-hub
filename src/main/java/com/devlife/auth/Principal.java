package com.devlife.auth;

import java.time.LocalDateTime;

// Who is asking, proven by a valid session token: the user, the session and the
// device it was opened from. Every permission check reads from here.
public record Principal(AuthUser user, String sessionId, String deviceId, LocalDateTime expiresAt) {

    public boolean can(Permission permission) {
        return user.role().allows(permission);
    }
}
