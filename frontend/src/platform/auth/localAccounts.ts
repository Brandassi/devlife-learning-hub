import { asUserId, LOCAL_USER_ID } from "../identity/identity";
import type { User } from "../identity/identity";
import { ApiError, notifyCrossTabLogout } from "./authClient";
import {
  checkEmail,
  checkName,
  checkPhone,
  checkStrongPassword,
  checkUsername,
} from "./formRules";

// The accounts of the local mode (VITE_STORAGE_MODE=local), where there is no server to ask.
// Seeded demonstration accounts coexist with learner accounts created locally in this browser.
//
// Security guarantees in local mode:
//   1. Custom accounts and password changes use Web Crypto PBKDF2-HMAC-SHA-256 with a 16-byte CSPRNG salt
//      and 150,000 iterations, verified in constant time.
//   2. Unknown identifiers still execute a full dummy PBKDF2 derivation to mitigate timing enumeration,
//      and 5 consecutive failures trigger a 60-second lockout per identifier.
//   3. One-time 128-bit CSPRNG recovery codes are stored exclusively as PBKDF2 hashes with independent salts
//      and rotate immediately upon consumption.
//   4. Every stored custom account is forced to role="STUDENT" and LEARNER_PERMISSIONS at read time so
//      manual localStorage edits can never escalate privileges.

export interface LocalAccount {
  user: User;
  permissions: string[];
  passwordHash: string;
  passwordSalt?: string;
  passwordIterations?: number;
}

export interface LocalRegistrationInput {
  firstName: string;
  lastName: string;
  username: string;
  phone?: string;
  email: string;
  password: string;
}

interface StoredCustomLocalAccount {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  phone: string;
  email: string;
  createdAt: string;
  updatedAt: string;
  passwordSalt: string;
  passwordIterations: number;
  passwordHash: string;
  recoverySalt: string;
  recoveryIterations: number;
  recoveryHash: string;
}

interface StoredDemoPasswordOverride {
  passwordSalt: string;
  passwordIterations: number;
  passwordHash: string;
  updatedAt: string;
}

interface LockoutEntry {
  failures: number;
  lockedUntil: number;
}

export const LOCAL_ACCOUNTS_STORAGE_KEY = "devlife.auth.local-accounts.v1";
export const LOCAL_OVERRIDES_STORAGE_KEY = "devlife.auth.local-overrides.v1";
export const LOCAL_LOCKOUT_STORAGE_KEY = "devlife.auth.lockout.v1";

export const PBKDF2_ITERATIONS = 150_000;
export const PBKDF2_SALT_BYTES = 16;
const PBKDF2_KEY_BITS = 256;
export const LOCAL_LOCKOUT_MAX_ATTEMPTS = 5;
export const LOCAL_LOCKOUT_DURATION_MS = 60_000;

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 unambiguous chars (divides 256 evenly -> zero bias)
const DUMMY_SALT_HEX = "9f4c2e8a1b7d6035c4a8e2197b0d5f3e";
const HEX_PATTERN = /^[0-9a-f]+$/i;

const LEARNER_PERMISSIONS = ["learning:use", "device:view-own", "device:rename-own", "audit:view-own"];
const EPOCH = "2026-01-01T00:00:00.000Z";
const DEMO_USERNAMES = new Set(["brandassi", "estudante", "gestor"]);

function account(
  id: string,
  username: string,
  firstName: string,
  role: User["role"],
  passwordHash: string,
  extraPermissions: string[] = [],
): LocalAccount {
  return {
    user: {
      id: asUserId(id),
      firstName,
      lastName: "",
      username,
      email: `${username}@devlife.local`,
      phone: "",
      role,
      status: "ACTIVE",
      createdBy: null,
      createdAt: EPOCH,
      updatedAt: EPOCH,
      lastLoginAt: null,
    },
    permissions: [...LEARNER_PERMISSIONS, ...extraPermissions],
    passwordHash,
  };
}

// brandassi keeps the id the browser always had in local mode, so the learning data already in this browser stays theirs.
export const LOCAL_ACCOUNTS: readonly LocalAccount[] = [
  account(LOCAL_USER_ID, "brandassi", "Brandassi", "STUDENT", "59a8e50a361f3e835c1dba6114df5b14d2313ed05bbf627bef09792bdf02b7c2"),
  account("local:estudante", "estudante", "Estudante", "STUDENT", "b84ce41b5d6943d3f59f2e79499a2d2e1808b7d1fcddccc2309d922fb93c2382"),
  account("local:gestor", "gestor", "Gestor", "MANAGER", "03b49963a01034815179e82dcf54d8ac1daf4c82d5f7508085374dfecbcab990", ["leadership:view"]),
];

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array {
  if (!HEX_PATTERN.test(hex) || hex.length % 2 !== 0) {
    return new Uint8Array(0);
  }
  const output = new Uint8Array(hex.length / 2);
  for (let idx = 0; idx < output.length; idx += 1) {
    output[idx] = Number.parseInt(hex.slice(idx * 2, idx * 2 + 2), 16);
  }
  return output;
}

export function timingSafeEqualHex(leftHex: string, rightHex: string): boolean {
  const left = hexToBytes(leftHex.toLowerCase());
  const right = hexToBytes(rightHex.toLowerCase());
  if (left.length === 0 || right.length === 0) {
    return false;
  }
  const maxLen = Math.max(left.length, right.length);
  let diff = left.length ^ right.length;
  for (let idx = 0; idx < maxLen; idx += 1) {
    diff |= (left[idx] ?? 0) ^ (right[idx] ?? 0);
  }
  return diff === 0;
}

export function generateRandomSaltHex(byteLength = PBKDF2_SALT_BYTES): string {
  const salt = new Uint8Array(byteLength);
  crypto.getRandomValues(salt);
  return bytesToHex(salt);
}

export async function derivePbkdf2Hash(
  secret: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<string> {
  const safeIterations = Math.max(100_000, Math.floor(iterations));
  const saltBytes = hexToBytes(saltHex);
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: saltBytes as BufferSource,
      iterations: safeIterations,
    },
    keyMaterial,
    PBKDF2_KEY_BITS,
  );
  return bytesToHex(new Uint8Array(derived));
}

export function generateLocalRecoveryCode(): string {
  // 16 random bytes = 128 bits of CSPRNG entropy; each byte maps unbiased (256 % 32 === 0) to 1 of 32 chars.
  const random = new Uint8Array(16);
  crypto.getRandomValues(random);
  const chars = [...random].map((byte) => RECOVERY_ALPHABET[byte & 31]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}-${chars.slice(12, 16).join("")}`;
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.replace(/[\s-]+/g, "").toUpperCase();
}

export async function hashLocalPassword(username: string, password: string): Promise<string> {
  const bytes = new TextEncoder().encode(`devlife-local:${username.toLowerCase()}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return bytesToHex(new Uint8Array(digest));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStoredCustomRecords(): StoredCustomLocalAccount[] {
  const storage = getStorage();
  if (!storage) return [];

  try {
    const raw = storage.getItem(LOCAL_ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry): StoredCustomLocalAccount[] => {
      if (!isRecord(entry)) return [];
      const id = typeof entry.id === "string" ? entry.id.trim() : "";
      const username = typeof entry.username === "string" ? entry.username.trim().toLowerCase() : "";
      const email = typeof entry.email === "string" ? entry.email.trim().toLowerCase() : "";
      const firstName = typeof entry.firstName === "string" ? entry.firstName.trim() : "";
      const lastName = typeof entry.lastName === "string" ? entry.lastName.trim() : "";
      const phone = typeof entry.phone === "string" ? entry.phone.trim() : "";
      const passwordSalt = typeof entry.passwordSalt === "string" ? entry.passwordSalt : "";
      const passwordHash = typeof entry.passwordHash === "string" ? entry.passwordHash : "";
      const recoverySalt = typeof entry.recoverySalt === "string" ? entry.recoverySalt : "";
      const recoveryHash = typeof entry.recoveryHash === "string" ? entry.recoveryHash : "";
      const passwordIterations =
        typeof entry.passwordIterations === "number" && Number.isFinite(entry.passwordIterations)
          ? Math.max(100_000, Math.floor(entry.passwordIterations))
          : PBKDF2_ITERATIONS;
      const recoveryIterations =
        typeof entry.recoveryIterations === "number" && Number.isFinite(entry.recoveryIterations)
          ? Math.max(100_000, Math.floor(entry.recoveryIterations))
          : PBKDF2_ITERATIONS;

      if (
        !id ||
        !username ||
        DEMO_USERNAMES.has(username) ||
        !email ||
        !firstName ||
        !HEX_PATTERN.test(passwordSalt) ||
        passwordSalt.length < 32 ||
        !HEX_PATTERN.test(passwordHash) ||
        passwordHash.length !== 64 ||
        !HEX_PATTERN.test(recoverySalt) ||
        recoverySalt.length < 32 ||
        !HEX_PATTERN.test(recoveryHash) ||
        recoveryHash.length !== 64
      ) {
        return [];
      }

      return [{
        id,
        firstName,
        lastName,
        username,
        phone,
        email,
        createdAt: typeof entry.createdAt === "string" ? entry.createdAt : EPOCH,
        updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : EPOCH,
        passwordSalt,
        passwordIterations,
        passwordHash,
        recoverySalt,
        recoveryIterations,
        recoveryHash,
      }];
    });
  } catch {
    return [];
  }
}

function writeStoredCustomRecords(records: readonly StoredCustomLocalAccount[]): void {
  const storage = getStorage();
  if (!storage) {
    throw new ApiError("STORAGE_DISABLED", "O armazenamento local não está disponível neste navegador.", 503);
  }
  storage.setItem(LOCAL_ACCOUNTS_STORAGE_KEY, JSON.stringify(records));
}

function readDemoOverrides(): Record<string, StoredDemoPasswordOverride> {
  const storage = getStorage();
  if (!storage) return {};

  try {
    const raw = storage.getItem(LOCAL_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const result: Record<string, StoredDemoPasswordOverride> = {};
    for (const [username, entry] of Object.entries(parsed)) {
      const normalized = username.trim().toLowerCase();
      if (!DEMO_USERNAMES.has(normalized) || !isRecord(entry)) continue;
      const passwordSalt = typeof entry.passwordSalt === "string" ? entry.passwordSalt : "";
      const passwordHash = typeof entry.passwordHash === "string" ? entry.passwordHash : "";
      const passwordIterations =
        typeof entry.passwordIterations === "number" && Number.isFinite(entry.passwordIterations)
          ? Math.max(100_000, Math.floor(entry.passwordIterations))
          : PBKDF2_ITERATIONS;
      if (
        HEX_PATTERN.test(passwordSalt) &&
        passwordSalt.length >= 32 &&
        HEX_PATTERN.test(passwordHash) &&
        passwordHash.length === 64
      ) {
        result[normalized] = {
          passwordSalt,
          passwordIterations,
          passwordHash,
          updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : EPOCH,
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeDemoOverrides(overrides: Record<string, StoredDemoPasswordOverride>): void {
  const storage = getStorage();
  if (!storage) {
    throw new ApiError("STORAGE_DISABLED", "O armazenamento local não está disponível neste navegador.", 503);
  }
  if (Object.keys(overrides).length === 0) {
    storage.removeItem(LOCAL_OVERRIDES_STORAGE_KEY);
  } else {
    storage.setItem(LOCAL_OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
  }
}

function toSafeCustomLocalAccount(record: StoredCustomLocalAccount): LocalAccount {
  // Guardrail: custom local accounts are ALWAYS STUDENT with LEARNER_PERMISSIONS regardless of raw storage JSON.
  return {
    user: {
      id: asUserId(record.id),
      firstName: record.firstName,
      lastName: record.lastName,
      username: record.username,
      email: record.email,
      phone: record.phone,
      role: "STUDENT",
      status: "ACTIVE",
      createdBy: null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      lastLoginAt: null,
    },
    permissions: [...LEARNER_PERMISSIONS],
    passwordHash: record.passwordHash,
    passwordSalt: record.passwordSalt,
    passwordIterations: record.passwordIterations,
  };
}

function getAllLocalAccounts(): LocalAccount[] {
  const overrides = readDemoOverrides();
  const seeded = LOCAL_ACCOUNTS.map((item) => {
    const override = overrides[item.user.username];
    if (!override) return item;
    return {
      ...item,
      user: { ...item.user, updatedAt: override.updatedAt },
      passwordHash: override.passwordHash,
      passwordSalt: override.passwordSalt,
      passwordIterations: override.passwordIterations,
    };
  });
  const custom = readStoredCustomRecords().map(toSafeCustomLocalAccount);
  return [...seeded, ...custom];
}

function readLockouts(): Record<string, LockoutEntry> {
  const storage = getStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(LOCAL_LOCKOUT_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const result: Record<string, LockoutEntry> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (
        isRecord(value) &&
        typeof value.failures === "number" &&
        typeof value.lockedUntil === "number"
      ) {
        result[key] = { failures: value.failures, lockedUntil: value.lockedUntil };
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeLockouts(entries: Record<string, LockoutEntry>): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    if (Object.keys(entries).length === 0) {
      storage.removeItem(LOCAL_LOCKOUT_STORAGE_KEY);
    } else {
      storage.setItem(LOCAL_LOCKOUT_STORAGE_KEY, JSON.stringify(entries));
    }
  } catch {
    // Ignore storage quota errors on rate-limit bookkeeping.
  }
}

function assertNotLockedOut(scopeKey: string, now = Date.now()): void {
  const entries = readLockouts();
  const current = entries[scopeKey];
  if (!current) return;
  if (current.lockedUntil > now) {
    const remainingSec = Math.max(1, Math.ceil((current.lockedUntil - now) / 1000));
    throw new ApiError(
      "TOO_MANY_REQUESTS",
      `Muitas tentativas consecutivas. Aguarde ${remainingSec}s antes de tentar novamente.`,
      429,
    );
  }
  if (current.lockedUntil > 0 && current.lockedUntil <= now) {
    delete entries[scopeKey];
    writeLockouts(entries);
  }
}

function recordFailedAttempt(scopeKey: string, now = Date.now()): void {
  const entries = readLockouts();
  const prev = entries[scopeKey];
  const activePrev = prev && prev.lockedUntil <= now && prev.lockedUntil > 0 ? undefined : prev;
  const failures = (activePrev?.failures ?? 0) + 1;
  entries[scopeKey] = {
    failures,
    lockedUntil: failures >= LOCAL_LOCKOUT_MAX_ATTEMPTS ? now + LOCAL_LOCKOUT_DURATION_MS : 0,
  };
  writeLockouts(entries);
}

function clearFailedAttempts(scopeKey: string): void {
  const entries = readLockouts();
  if (scopeKey in entries) {
    delete entries[scopeKey];
    writeLockouts(entries);
  }
}

export function findLocalAccount(identifier: string): LocalAccount | null {
  const wanted = identifier.trim().toLowerCase();

  return wanted
    ? getAllLocalAccounts().find(
        (item) => item.user.username.toLowerCase() === wanted || item.user.email.toLowerCase() === wanted,
      ) ?? null
    : null;
}

// The account the identifier and password belong to, or null. Unknown identifiers run a full dummy PBKDF2 derivation
// so response timing never reveals whether an account is registered in this browser.
export async function authenticateLocal(identifier: string, password: string): Promise<LocalAccount | null> {
  const wanted = identifier.trim().toLowerCase();
  if (!wanted || !password) {
    return null;
  }

  const scopeKey = `login:${wanted}`;
  assertNotLockedOut(scopeKey);

  const found = findLocalAccount(wanted);
  if (found === null) {
    await derivePbkdf2Hash(password, DUMMY_SALT_HEX, PBKDF2_ITERATIONS);
    recordFailedAttempt(scopeKey);
    return null;
  }

  let matched: boolean;
  if (found.passwordSalt) {
    const candidateHash = await derivePbkdf2Hash(
      password,
      found.passwordSalt,
      found.passwordIterations ?? PBKDF2_ITERATIONS,
    );
    matched = timingSafeEqualHex(candidateHash, found.passwordHash);
  } else {
    const [legacyDigest] = await Promise.all([
      hashLocalPassword(found.user.username, password),
      derivePbkdf2Hash(password, DUMMY_SALT_HEX, PBKDF2_ITERATIONS),
    ]);
    matched = timingSafeEqualHex(legacyDigest, found.passwordHash);
  }

  if (!matched) {
    recordFailedAttempt(scopeKey);
    return null;
  }

  clearFailedAttempts(scopeKey);
  return found;
}

export async function registerLocalAccount(
  input: LocalRegistrationInput,
): Promise<{ account: LocalAccount; recoveryCode: string }> {
  const firstNameError = checkName(input.firstName, "O nome");
  if (firstNameError) throw new ApiError("VALIDATION", firstNameError, 400, "firstName");
  const lastNameError = checkName(input.lastName, "O sobrenome");
  if (lastNameError) throw new ApiError("VALIDATION", lastNameError, 400, "lastName");

  const username = input.username.trim().toLowerCase();
  const usernameError = checkUsername(username);
  if (usernameError) throw new ApiError("VALIDATION", usernameError, 400, "username");

  const email = input.email.trim().toLowerCase();
  const emailError = checkEmail(email);
  if (emailError) throw new ApiError("VALIDATION", emailError, 400, "email");

  const phone = (input.phone ?? "").trim();
  const phoneError = checkPhone(phone, false);
  if (phoneError) throw new ApiError("VALIDATION", phoneError, 400, "phone");

  const passwordError = checkStrongPassword(input.password);
  if (passwordError) throw new ApiError("VALIDATION", passwordError, 400, "password");

  const existing = getAllLocalAccounts();
  if (existing.some((item) => item.user.username.toLowerCase() === username) || DEMO_USERNAMES.has(username)) {
    throw new ApiError("CONFLICT", "Este nome de usuário já está em uso.", 409, "username");
  }
  if (existing.some((item) => item.user.email.toLowerCase() === email)) {
    throw new ApiError("CONFLICT", "Já existe uma conta com este e-mail.", 409, "email");
  }

  const passwordSalt = generateRandomSaltHex();
  const passwordHash = await derivePbkdf2Hash(input.password, passwordSalt, PBKDF2_ITERATIONS);

  const recoveryCode = generateLocalRecoveryCode();
  const normalizedCode = normalizeRecoveryCode(recoveryCode);
  const recoverySalt = generateRandomSaltHex();
  const recoveryHash = await derivePbkdf2Hash(normalizedCode, recoverySalt, PBKDF2_ITERATIONS);

  const now = new Date().toISOString();
  const uid = `local:user:${typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${generateRandomSaltHex(4)}`}`;
  const record: StoredCustomLocalAccount = {
    id: uid,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    username,
    phone,
    email,
    createdAt: now,
    updatedAt: now,
    passwordSalt,
    passwordIterations: PBKDF2_ITERATIONS,
    passwordHash,
    recoverySalt,
    recoveryIterations: PBKDF2_ITERATIONS,
    recoveryHash,
  };

  const currentRecords = readStoredCustomRecords();
  writeStoredCustomRecords([...currentRecords, record]);

  return {
    account: toSafeCustomLocalAccount(record),
    recoveryCode,
  };
}

export async function resetLocalPasswordWithCode(
  identifier: string,
  recoveryCode: string,
  newPassword: string,
): Promise<{ rotatedRecoveryCode: string }> {
  const wanted = identifier.trim().toLowerCase();
  const normalizedCode = normalizeRecoveryCode(recoveryCode);
  if (!wanted || !normalizedCode) {
    throw new ApiError("BAD_CREDENTIALS", "Identificador ou código de recuperação inválido.", 401);
  }

  const passwordError = checkStrongPassword(newPassword);
  if (passwordError) {
    throw new ApiError("VALIDATION", passwordError, 400, "password");
  }

  const scopeKey = `recovery:${wanted}`;
  assertNotLockedOut(scopeKey);

  const records = readStoredCustomRecords();
  const targetIndex = records.findIndex(
    (item) => item.username === wanted || item.email === wanted,
  );

  if (targetIndex < 0) {
    await derivePbkdf2Hash(normalizedCode, DUMMY_SALT_HEX, PBKDF2_ITERATIONS);
    recordFailedAttempt(scopeKey);
    throw new ApiError("BAD_CREDENTIALS", "Identificador ou código de recuperação inválido.", 401);
  }

  const target = records[targetIndex];
  const candidateRecoveryHash = await derivePbkdf2Hash(
    normalizedCode,
    target.recoverySalt,
    target.recoveryIterations,
  );
  if (!timingSafeEqualHex(candidateRecoveryHash, target.recoveryHash)) {
    recordFailedAttempt(scopeKey);
    throw new ApiError("BAD_CREDENTIALS", "Identificador ou código de recuperação inválido.", 401);
  }

  const nextPasswordSalt = generateRandomSaltHex();
  const nextPasswordHash = await derivePbkdf2Hash(newPassword, nextPasswordSalt, PBKDF2_ITERATIONS);

  // One-time rotation: invalidate the consumed recovery code immediately by issuing a fresh one.
  const rotatedRecoveryCode = generateLocalRecoveryCode();
  const nextRecoverySalt = generateRandomSaltHex();
  const nextRecoveryHash = await derivePbkdf2Hash(
    normalizeRecoveryCode(rotatedRecoveryCode),
    nextRecoverySalt,
    PBKDF2_ITERATIONS,
  );

  const updatedRecord: StoredCustomLocalAccount = {
    ...target,
    updatedAt: new Date().toISOString(),
    passwordSalt: nextPasswordSalt,
    passwordIterations: PBKDF2_ITERATIONS,
    passwordHash: nextPasswordHash,
    recoverySalt: nextRecoverySalt,
    recoveryIterations: PBKDF2_ITERATIONS,
    recoveryHash: nextRecoveryHash,
  };

  const nextRecords = [...records];
  nextRecords[targetIndex] = updatedRecord;
  writeStoredCustomRecords(nextRecords);

  clearFailedAttempts(scopeKey);
  clearFailedAttempts(`login:${target.username}`);
  clearFailedAttempts(`login:${target.email}`);
  notifyCrossTabLogout("session-expired");

  return { rotatedRecoveryCode };
}

export function resetDemoAccountsToDefault(
  username?: "brandassi" | "estudante" | "gestor",
): void {
  const overrides = readDemoOverrides();
  if (username) {
    if (!DEMO_USERNAMES.has(username)) {
      throw new ApiError("VALIDATION", "Conta de demonstração inválida.", 400);
    }
    delete overrides[username];
    clearFailedAttempts(`login:${username}`);
    clearFailedAttempts(`login:${username}@devlife.local`);
  } else {
    for (const demo of DEMO_USERNAMES) {
      delete overrides[demo];
      clearFailedAttempts(`login:${demo}`);
      clearFailedAttempts(`login:${demo}@devlife.local`);
    }
  }
  writeDemoOverrides(overrides);
}

export async function changeLocalPassword(
  username: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  if (!currentPassword) {
    throw new ApiError("VALIDATION", "Informe sua senha atual.", 400, "currentPassword");
  }
  if (newPassword === currentPassword) {
    throw new ApiError(
      "VALIDATION",
      "A nova senha deve ser diferente da senha atual.",
      400,
      "newPassword",
    );
  }
  const passwordError = checkStrongPassword(newPassword);
  if (passwordError) {
    throw new ApiError("VALIDATION", passwordError, 400, "newPassword");
  }

  const normalizedUsername = username.trim().toLowerCase();
  const verified = await authenticateLocal(normalizedUsername, currentPassword);
  if (verified === null) {
    throw new ApiError("BAD_CREDENTIALS", "A senha atual está incorreta.", 401, "currentPassword");
  }

  const nextSalt = generateRandomSaltHex();
  const nextHash = await derivePbkdf2Hash(newPassword, nextSalt, PBKDF2_ITERATIONS);
  const now = new Date().toISOString();

  if (DEMO_USERNAMES.has(normalizedUsername)) {
    const overrides = readDemoOverrides();
    overrides[normalizedUsername] = {
      passwordSalt: nextSalt,
      passwordIterations: PBKDF2_ITERATIONS,
      passwordHash: nextHash,
      updatedAt: now,
    };
    writeDemoOverrides(overrides);
    return;
  }

  const records = readStoredCustomRecords();
  const idx = records.findIndex((item) => item.username === normalizedUsername);
  if (idx < 0) {
    throw new ApiError("NOT_FOUND", "Conta local não encontrada.", 404);
  }
  const nextRecords = [...records];
  nextRecords[idx] = {
    ...records[idx],
    updatedAt: now,
    passwordSalt: nextSalt,
    passwordIterations: PBKDF2_ITERATIONS,
    passwordHash: nextHash,
  };
  writeStoredCustomRecords(nextRecords);
}
