# DevLife authentication and platform

One login, one user database, one session model. The experience changes with the role.

```
Browser ──(session token)──► Java bridge ──► MySQL
 login page                   AuthService     users, auth_sessions
 session token only           BCrypt, roles   (learner tables as before)
```

The server is the source of truth for who someone is and what they may do. The browser holds a **session token** and a copy of what the server said about it; it hides what the server would refuse, and the server refuses it anyway.

## Accounts

`users` (MySQL, created by `--init-schema`):

| Column | Notes |
|---|---|
| `id` | UUID |
| `first_name`, `last_name`, `username`, `phone`, `email` | `username` and `email` are unique, case-insensitively |
| `password_hash` | BCrypt, cost 12, own random salt. The password is never stored or logged |
| `role` | `ADMIN` or `STUDENT`. One role per user |
| `status` | `ACTIVE` or `DISABLED`. **Users are never deleted** |
| `bootstrap_slot` | `1` for the bootstrap administrator, `NULL` for everyone else; its unique key is what makes a second bootstrap administrator impossible |
| `created_by`, `created_at`, `updated_at`, `last_login_at` | `created_by` is null for the bootstrap administrator and for self-registered students |

`auth_sessions`: one row per signed-in browser: `id`, `token_hash` (SHA-256 of the token: **the token itself is never stored**), `user_id`, `device_id`, `user_agent`, `remember`, `created_at`, `last_seen_at`, `expires_at`, `revoked_at`.

## Sessions

- Login returns a random 256-bit token. A session lasts 12 hours, or 30 days with "Remember session".
- The browser keeps only the token: in `localStorage` when remembered (survives closing the browser), otherwise in `sessionStorage`. Both survive a page refresh. Key: `devlife.auth.token.v1`. No password and no user data is stored.
- Every request is checked: unknown token → `401 UNAUTHENTICATED`; ended or expired → `401 SESSION_EXPIRED`; disabled account → `403 ACCOUNT_DISABLED`.
- Disabling a user, changing their role or password ends all their sessions at once. The browser notices at its next request, or within a minute (a periodic check), and returns to `/login` with a message.
- Five wrong passwords for one account lock sign-in for a minute (`429 TOO_MANY_ATTEMPTS`). An unknown user and a wrong password get the same answer and cost the same time.
- `auth_sessions.device_id` is the browser's device id from the device registry (`X-DevLife-Device`), which is what links a session to a device.

## Roles and permissions

Defined once, server-side (`com.devlife.auth.Role`, `Permission`); the browser receives the list with its session and the **Roles** page reads it from `GET /api/platform/roles`.

| Permission | STUDENT, MODERATOR | MANAGER | ADMIN |
|---|:-:|:-:|:-:|
| `learning:use`, `device:view-own`, `device:rename-own`, `audit:view-own` | ✓ | ✓ | ✓ |
| `system:auto-sync` (the platform keeping browser and MySQL in step) | ✓ | ✓ | ✓ |
| `leadership:view` (the executive panel: progress, governance numbers and feedback of collaborators) | | ✓ | ✓ |
| `admin:manual-sync` (Push / Pull / Sync Now, on purpose) | | | ✓ |
| `sync:view`, `device:view-all`, `audit:view-all`, `platform:view`, `analytics:view-all`, `recovery:use` | | | ✓ |
| `user:manage`, `user:create-administrator` | | | ✓ |

The server enforces this on every request (`Principal.require`): a role that does not hold the permission gets `403 FORBIDDEN`
("Somente administradores podem acessar este recurso."). The browser's copy of the table (`platform/identity/permissions.ts`) only
decides what to show. Besides the permission, a person's own data stays theirs: progress and feedback of somebody else need
`leadership:view`, and a feedback can only be acknowledged or answered by the person it was written for.

## Bootstrap administrator

The platform starts with no accounts. While **no administrator exists**, `/login` offers a first-access card that creates **Gustavo Silva Brandassi dos Santos** (`gustavo`, `ADMIN`); the person chooses e-mail, phone and password (nothing is in the code or in a file). The server then refuses it for good (`409 BOOTSTRAP_UNAVAILABLE`), even if that administrator is later disabled. After that only an administrator creates administrators. A student cannot register as `gustavo`.

Guards the database enforces: usernames and e-mails are unique; the bootstrap is one statement that refuses when any administrator exists; no change may leave the platform without an **active** administrator, and nobody may disable their own account or change their own role.

## HTTP API (all under the bridge, `http://localhost:8787`)

| Request | Who |
|---|---|
| `GET /api/auth/bootstrap`, `POST /api/auth/bootstrap` | anyone, while no administrator exists |
| `POST /api/auth/login` `{identifier, password, remember}` | anyone |
| `POST /api/auth/register` | anyone: always creates a **student**; a requested role is ignored |
| `GET /api/auth/session`, `POST /api/auth/logout` | signed in |
| `GET /api/users?search=&role=&status=`, `POST /api/users`, `PATCH /api/users/{id}`, `POST /api/users/{id}/disable`, `.../activate` | `user:manage` (`user:create-administrator` to make an administrator) |
| `GET /api/platform/summary`, `analytics`, `devices`, `roles`, `ownership`, `health` | administrators |
| `GET /api/manager/students`, `GET /api/users/{id}/progress`, `GET\|POST /api/manager/feedback/...` | `leadership:view` (a person's own progress and feedback: themselves) |
| `GET\|PUT /api/{progress,timeline,reviews,practice,mastery,notes,snapshot}` | `system:auto-sync`; with `X-DevLife-Sync-Intent: manual`, `admin:manual-sync` |
| `GET /api/health` | open; database and error detail only for administrators |

Errors are `{"error": {"code", "message", "field"?}}`; validation failures name the `field`.

## Running it

```bash
# once (and after pulling a version with new tables): safe to repeat
DEVLIFE_MYSQL_PASSWORD=... mvn exec:java -Ddevlife.main=com.devlife.persistence.StorageServerRunner -Dexec.args=--init-schema
# the bridge (accounts need storage.mode=hybrid or mysql)
DEVLIFE_MYSQL_PASSWORD=... MAVEN_OPTS="-Djava.net.preferIPv4Stack=true" mvn exec:java -Ddevlife.main=com.devlife.persistence.StorageServerRunner
cd frontend && VITE_STORAGE_MODE=hybrid ./node_modules/.bin/vite --mode development  # http://localhost:5173 → /login
```

Without the bridge nobody can sign in: the login page says so and offers to retry. The learner's data stays in the browser's storage meanwhile.

## Frontend

| Piece | Where |
|---|---|
| `AuthenticationService`, `SessionService`, `UserService`, platform queries | `src/platform/auth/` |
| `PlatformSession` (the user, the permissions the server granted) and the `SessionProvider` seam | `src/platform/identity/` |
| `ExperienceMode` (`ADMIN` \| `STUDENT`), navigation per mode, where each role starts | `src/platform/experience/` |
| Route rules (`ROUTE_RULES`) and the guard that reads them | `platform/identity/permissions.ts`, `components/auth/RouteGuard.tsx` |
| Toasts (Sonner): one `notify.*` per event, and flash messages that survive the reload after signing in or out | `src/platform/notifications/` |

Start-up order (`src/main.tsx`): register the device → ask the server about the session → nobody signed in: **only the login page loads** (no stores, no sync) → signed in: sync starts as that user, then the app.

Routes: `/login` (public); `/` and the learning routes (any signed-in user); `/platform`, `/platform/analytics`, `/users`, `/roles`, `/devices`, `/sync`, `/recovery` (administrators; `/backup` redirects to `/recovery`).

## Synchronization and the student

Students never run Push or Pull, and never see the Sync Center, Recovery, database or bridge errors, signature mismatches or pending writes. They get one plain sentence in the sidebar ("Estamos sincronizando seu progresso." / "Tentaremos novamente automaticamente."). The manual operations send `X-DevLife-Sync-Intent: manual`, which the server refuses to anyone but an administrator.

## Known limit (Sprint 22)

Accounts are separate, but the **learner data is not owned by a user yet**: the learner tables have no `user_id`, and the browser's storage is shared by whoever signs in on it. Today every account sees the same progress. Per-user ownership of the data, per-device sync and conflict handling between devices are Sprint 22; the foundations (session ↔ device link, `created_by`, the audit trail with user/device/session ids) are in place.
