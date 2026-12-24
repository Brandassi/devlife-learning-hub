import { getApp, getApps, initializeApp } from "firebase/app";
import type { FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import type { Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import { readFirebaseSettings } from "./firebaseConfig";
import type { FirebaseSettings } from "./firebaseConfig";

// The Firebase SDK, started once. Firestore keeps the SDK's default memory cache: nothing of a person's data is
// left on disk by the SDK after they sign out (the app's own working copy is the only offline store, and it is
// set aside per account by platform/ownership).

export interface Firebase {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  settings: FirebaseSettings;
}

let started: Firebase | null = null;

export function getFirebase(): Firebase {
  if (started !== null) {
    return started;
  }

  const settings = readFirebaseSettings();
  const app = getApps().length > 0 ? getApp() : initializeApp(settings.options);
  const auth = getAuth(app);
  const db = getFirestore(app);

  if (settings.useEmulators) {
    connectAuthEmulator(auth, `http://${settings.emulatorHost}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, settings.emulatorHost, 8080);
  }

  started = { app, auth, db, settings };

  return started;
}
