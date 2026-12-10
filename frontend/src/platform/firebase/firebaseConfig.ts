// The Firebase project the app talks to, read from the build's VITE_FIREBASE_* variables. These are the *web app*
// settings Firebase hands out for a client (they identify the project, they are not credentials: what protects the
// data is Firebase Authentication and the Firestore rules). Admin credentials never belong here.
//
//   VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID   required
//   VITE_FIREBASE_USE_EMULATORS=true     talk to the local Emulator Suite instead (auth 9099, firestore 8080)
//   VITE_FIREBASE_EMULATOR_HOST          default 127.0.0.1

export interface FirebaseSettings {
  options: { apiKey: string; authDomain: string; projectId: string; appId: string };
  useEmulators: boolean;
  emulatorHost: string;
}

// What the person sees when the build has no (or incomplete) Firebase settings: never a silent fallback to a profile.
export class FirebaseConfigError extends Error {
  readonly missing: string[];

  constructor(missing: string[]) {
    super(`Faltam variáveis do Firebase neste build: ${missing.join(", ")}.`);
    this.name = "FirebaseConfigError";
    this.missing = missing;
  }
}

const REQUIRED = [
  ["apiKey", "VITE_FIREBASE_API_KEY"],
  ["authDomain", "VITE_FIREBASE_AUTH_DOMAIN"],
  ["projectId", "VITE_FIREBASE_PROJECT_ID"],
  ["appId", "VITE_FIREBASE_APP_ID"],
] as const;

export function readFirebaseSettings(env: Record<string, unknown> = import.meta.env): FirebaseSettings {
  const useEmulators = String(env.VITE_FIREBASE_USE_EMULATORS ?? "").trim().toLowerCase() === "true";
  const text = (name: string): string => (typeof env[name] === "string" ? (env[name] as string).trim() : "");
  const missing: string[] = [];
  const values: Record<string, string> = {};

  for (const [field, variable] of REQUIRED) {
    const value = text(variable);

    // The emulators need no real key: a demo project is enough (and cannot reach the real service).
    if (value === "" && useEmulators) {
      values[field] = field === "projectId" ? "demo-devlife" : field === "authDomain" ? "localhost" : `demo-${field}`;
    } else if (value === "") {
      missing.push(variable);
    } else {
      values[field] = value;
    }
  }

  if (missing.length > 0) {
    throw new FirebaseConfigError(missing);
  }

  return {
    options: { apiKey: values.apiKey, authDomain: values.authDomain, projectId: values.projectId, appId: values.appId },
    useEmulators,
    emulatorHost: text("VITE_FIREBASE_EMULATOR_HOST") || "127.0.0.1",
  };
}
