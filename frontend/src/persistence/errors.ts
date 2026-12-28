// Why a storage operation or a backup import failed. The Java codes
// (StorageErrorCode) keep their names; the others only exist in the browser.
export type StorageErrorCode =
  // From the MySQL side.
  | "CONNECTION_REFUSED"
  | "DATABASE_UNAVAILABLE"
  | "INVALID_CREDENTIALS"
  | "MISSING_DATABASE"
  | "MISSING_SCHEMA"
  | "INVALID_DATA"
  | "STORAGE_DISABLED"
  | "NOT_FOUND"
  | "PAYLOAD_TOO_LARGE"
  | "INTERNAL"
  // The server turned the request down: no session, or the role does not allow it.
  | "UNAUTHENTICATED"
  | "SESSION_EXPIRED"
  | "FORBIDDEN"
  // The bridge itself does not answer.
  | "SERVER_UNREACHABLE"
  // The browser's own storage.
  | "LOCAL_STORAGE_UNAVAILABLE"
  | "QUOTA_EXCEEDED"
  // The Firestore daily quota (Spark plan): the browser's copy is safe and the sync waits for the quota to renew.
  | "REMOTE_QUOTA_EXCEEDED"
  // A backup file.
  | "CORRUPT_BACKUP"
  | "UNSUPPORTED_VERSION"
  | "MISSING_SECTION"
  | "INVALID_STRUCTURE";

export class StorageError extends Error {
  readonly code: StorageErrorCode;
  // What the technical side said, for the details line.
  readonly detail?: string;

  constructor(code: StorageErrorCode, message: string, detail?: string) {
    super(message);
    this.name = "StorageError";
    this.code = code;
    this.detail = detail;
  }
}

const REMOTE_CODES: ReadonlySet<string> = new Set<StorageErrorCode>([
  "CONNECTION_REFUSED",
  "DATABASE_UNAVAILABLE",
  "INVALID_CREDENTIALS",
  "MISSING_DATABASE",
  "MISSING_SCHEMA",
  "INVALID_DATA",
  "STORAGE_DISABLED",
  "NOT_FOUND",
  "PAYLOAD_TOO_LARGE",
  "INTERNAL",
  "UNAUTHENTICATED",
  "SESSION_EXPIRED",
  "FORBIDDEN",
]);

export function toRemoteCode(value: unknown): StorageErrorCode {
  return typeof value === "string" && REMOTE_CODES.has(value)
    ? (value as StorageErrorCode)
    : "INTERNAL";
}

export function toStorageError(error: unknown): StorageError {
  return error instanceof StorageError
    ? error
    : new StorageError(
        "INTERNAL",
        "Erro inesperado no armazenamento",
        error instanceof Error ? error.message : String(error),
      );
}

// The failures that mean "the database is not there", as opposed to "the data
// is wrong": the app keeps working on the browser's copy.
export function isUnavailable(code: StorageErrorCode): boolean {
  return (
    code === "SERVER_UNREACHABLE" ||
    code === "CONNECTION_REFUSED" ||
    code === "DATABASE_UNAVAILABLE" ||
    code === "INVALID_CREDENTIALS" ||
    code === "MISSING_DATABASE" ||
    code === "MISSING_SCHEMA" ||
    code === "STORAGE_DISABLED" ||
    code === "UNAUTHENTICATED" ||
    code === "SESSION_EXPIRED" ||
    code === "REMOTE_QUOTA_EXCEEDED"
  );
}
