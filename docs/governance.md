# Governance and War Room records

What a learner did in the API governance exercises (homologation inbox, OpenAPI audits) and in the War Room Lab, kept in
MySQL so leadership can read it from any device. It follows the app's offline-first rule: the browser's `localStorage` is
the immediate cache and the bridge (MySQL) is the shared copy.

```
action in the UI ──► localStorage (at once) ──► POST /api/.../sync (in the background) ──► MySQL
app start        ──► the same POST sends what the device holds and brings back what the server holds
/manager         ──► GET /api/.../{userId}  (the selected collaborator's numbers, from MySQL)
```

Without MySQL (`storage.mode=local`) nothing is sent and the browser's copy is all there is. In the Firebase mode
(`docs/firebase.md`) the same records travel to Cloud Firestore (`users/{uid}/govRecords`, `govTombstones`, `govMeta`) with the
rules described below, ported to `frontend/src/persistence/firestore/governanceRules.ts`.

## Tables (`db/schema.sql`, also created when the bridge starts)

| Table | Columns | One row per |
|---|---|---|
| `user_governance_decisions` | `id`, `user_id`, `request_id`, `status` (`APPROVED` \| `CHANGES_REQUESTED`), `attempts`, `auditor_notes` (JSON list), `decided_at` | user and homologation request |
| `user_incident_resolutions` | `id`, `user_id`, `incident_id`, `selected_option`, `is_correct`, `attempts`, `resolved_at` | user and War Room incident |
| `user_openapi_audits` | `id`, `user_id`, `contract_id`, `attempts`, `audited_at` | user and OpenAPI contract |
| `user_engineering_activities` | `id`, `user_id`, `activity_id`, `recorded`, `observed_at` | user and observed learning milestone |
| `user_incident_streaks` | `user_id`, `current_streak`, `last_date_utc`, `updated_at` | user (the daily streak) |
| `user_governance_tombstones` | `id`, `user_id`, `channel`, `record_id`, `removed_at` | user, channel and record that was cleared |

`user_id` references `users(id)` and the rows go with the account (`ON DELETE CASCADE`). `attempts` is not in the first
design: it is what the accuracy of the decisions is computed from (correct decisions over tries).

## Endpoints

| Endpoint | Body / answer |
|---|---|
| `POST /api/governance/inbox/sync` | `{decisions: [{requestId, status, attempts, auditorNotes, decidedAt}], remove: [...]}` |
| `GET /api/governance/inbox/{userId}` | `{userId, decisions: [...], removed: [...]}` |
| `POST /api/incidents/sync` | `{resolutions: [{incidentId, selectedOption, isCorrect, attempts, resolvedAt}], remove: [...], streak: {currentStreak, lastDateUtc}}` |
| `GET /api/incidents/{userId}` | `{userId, resolutions: [...], removed: [...], streak: {currentStreak, lastDateUtc, updatedAt} \| null}` |
| `POST /api/governance/audits/sync` | `{audits: [{contractId, attempts, auditedAt}], remove: [...]}` |
| `GET /api/governance/audits/{userId}` | `{userId, audits: [...], removed: [...]}` |
| `POST /api/governance/activities/sync` | `{activities: [{id, observedAt}], remove: [...]}` |
| `GET /api/governance/activities/{userId}` | `{userId, activities: [...], removed: [...]}` |

- **Who.** A sync always writes the signed-in user's own rows; the request never names who writes. Reading is allowed for
  the user themselves and for `MANAGER` and `ADMIN` (`403 FORBIDDEN` otherwise). Every request needs a session (`401`).
- **Idempotent and ordered by time.** A record that is already stored is replaced only by a copy that is not older, so a
  device that was offline cannot overwrite a newer decision, and sending the same batch twice changes nothing.
- **Atomic.** One sync is one transaction; the answer is the user's records as they are afterwards.
- **Checked.** Ids are 1 to 64 characters (letters, digits, `.`, `_`, `-`), `status` is one of the two values, `attempts` is
  1 to 1000, a moment may not be more than 10 minutes in the future, at most 100 records and 10 notes (500 characters each)
  per sync, and the body is at most 256 KB. An invalid record refuses the whole sync (`400 INVALID_DATA`).

### Clearing: tombstones

`remove` is a list of ids, or of `{id, removedAt}` (the clock of the device that cleared; the server's own when it is an id).
Clearing deletes the copies that existed at that moment **and leaves a tombstone**:

- a record sent later with a moment **not after** the tombstone is ignored: a second device that still holds an older copy
  cannot bring it back as a new one;
- a record **after** the tombstone is a new decision and is accepted;
- a clearing older than the stored row does not delete it (the row is newer than the clearing);
- every answer lists the tombstones in `removed`, so a device drops its own copies that are not newer than them, instead of
  sending them forever.

### The streak

`current_streak` is the run of consecutive UTC days that ends at `last_date_utc`. It travels with the incident sync and
is joined, not replaced: two runs that overlap or touch (one ends the day before the other starts) are the same run seen
by two devices and become one (the union); runs that are apart are different runs and the later one is the streak.
So a device that knows only some of the days cannot shorten what another reported, and a device that receives the run adds
those days to its own history. Whether a run is still alive is the reader's decision: it is when `last_date_utc` is today or
yesterday (`effectiveStreak` in `incidentLabService.ts`). `last_date_utc` may not be after tomorrow (UTC) or before 2020.

## The browser (`frontend/src/services`)

- `governanceSync.ts`: the transport, the queue of removals (with the moment they were made) kept while the bridge was away
  (`devlife.governance_sync_pending.v1`), the tombstone handling and one sync at a time per channel. What is sent is always the whole set the device holds, so a failed sync is healed by
  the next one; a failure is never shown to the learner.
- `apiApprovalService.ts`, `incidentLabService.ts`, `apiGovernanceService.ts`: keep the existing keys
  (`devlife.governance_inbox.v1`, `devlife.incident_lab.v1`, `devlife.governance_audits.v1`) and send after each action.
- `engineeringActivityService.ts` records linter execution, copied/exported approval feedback, compliant studio modules,
  copied review sheets and completed traffic tests. The resilience badge requires requests actually rejected by an open
  circuit, not merely failed upstream requests. The fifth studio milestone requires a compliant copied sheet and a completed
  test. These are historical achievements, not the current draft. First incident results are recorded from this version;
  for older records only single-attempt diagnoses reveal the first result, so the accuracy covers known first attempts.
- `governanceMetrics.ts`: `loadGovernanceMetrics(userId, isOwn)` reads the numbers from the server; only the person's own
  numbers may fall back to this browser. Somebody else's numbers are never shown as zeros when the server cannot be asked.

## Known limits

- Tombstones compare moments, so they trust the clocks of the devices (a device whose clock is far behind could see a
  decision it just made treated as older than a clearing). A person's own device uses one clock for both, so in practice
  the clearing and the later decision are seconds apart in the same clock.
- A tombstone is never deleted: there is one per cleared record, and the catalogs are small.
- The study time (`/api/events/focus-total`) is still per session, so the executive report shows it only for the signed-in user.

## Tests

`frontend/scripts/incidentGovernance.test.mjs` covers the browser side with a stand-in for the bridge that applies the same rules,
and the permission rules over **real HTTP**: it starts the real `StorageApiServer` through
`frontend/scripts/fixtures/GovernanceAccessProbe.java` (the database is unreachable on purpose and the sessions are stand-ins,
through `StorageApiServer.Authenticator`) and checks that a student asking for another person's records gets `403 FORBIDDEN` on
the three endpoints, while the owner and a manager pass the check. It needs `mvn compile` first and skips itself, saying why, when
`target/classes` or Maven is missing.
