import { asUserId, LOCAL_USER_ID } from "../identity/identity";
import type { User } from "../identity/identity";

// The demo accounts of the local mode (VITE_STORAGE_MODE=local), where there is no server to ask.
// They exist only so one browser can hold several people apart: each account owns its own learning data
// (see platform/ownership), and nobody is signed in until one of them proves who they are.
//
// This is a demonstration login, not security: the browser can read everything in it. The passwords are
// kept as SHA-256 digests only so they are not written in the source in plain text.
//
//   username    role      password
//   brandassi   STUDENT   devlife
//   estudante   STUDENT   devlife
//   gestor      MANAGER   devlife

export interface LocalAccount {
  user: User;
  permissions: string[];
  passwordHash: string;
}

const LEARNER_PERMISSIONS = ["learning:use", "device:view-own", "device:rename-own", "audit:view-own"];
const EPOCH = "2026-01-01T00:00:00.000Z";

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

export async function hashLocalPassword(username: string, password: string): Promise<string> {
  const bytes = new TextEncoder().encode(`devlife-local:${username.toLowerCase()}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function findLocalAccount(identifier: string): LocalAccount | null {
  const wanted = identifier.trim().toLowerCase();

  return wanted
    ? LOCAL_ACCOUNTS.find((item) => item.user.username === wanted || item.user.email === wanted) ?? null
    : null;
}

// The account the identifier and password belong to, or null. The same answer for an unknown name and a wrong password.
export async function authenticateLocal(identifier: string, password: string): Promise<LocalAccount | null> {
  const found = findLocalAccount(identifier);

  if (found === null) {
    return null;
  }

  return (await hashLocalPassword(found.user.username, password)) === found.passwordHash ? found : null;
}
