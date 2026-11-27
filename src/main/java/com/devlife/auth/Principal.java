package com.devlife.auth;

import com.devlife.persistence.StorageErrorCode;
import com.devlife.persistence.StorageException;

import java.time.LocalDateTime;

// Who is asking, proven by a valid session token: the user, the session and the
// device it was opened from. Every permission check reads from here.
public record Principal(AuthUser user, String sessionId, String deviceId, LocalDateTime expiresAt) {

    // What the user's role holds (see Role); nothing is granted beyond it.
    public boolean can(Permission permission) {
        return user.role().allows(permission);
    }

    // Refuses with 403 FORBIDDEN when the role does not hold the permission.
    public void require(Permission permission) throws StorageException {
        if (!can(permission)) {
            throw new StorageException(StorageErrorCode.FORBIDDEN, Role.administratorsOnly(permission)
                    ? "Somente administradores podem acessar este recurso."
                    : "Somente a liderança e os administradores podem acessar este recurso.");
        }
    }
}
