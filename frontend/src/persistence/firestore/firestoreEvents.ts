import { collection, doc, getAggregateFromServer, query, sum, where, writeBatch } from "firebase/firestore";
import { getFirebase } from "../../platform/firebase/firebaseApp";
import { StorageError } from "../errors";
import { toSyncError } from "./firestoreSyncClient";

// The learning events (docs/events.md) on Cloud Firestore: users/{uid}/events/{id}. The event id is the document id,
// so sending a batch again stores nothing twice (the same "at least once is safe" the Java bridge gives).

interface SentEvent {
  id: string;
  eventType: string;
  conceptId: string | null;
  occurredAt: string;
  payload: Record<string, unknown>;
}

interface BatchAnswer {
  accepted: number;
  duplicates: number;
  rejected: number;
  results: Array<{ index: number; id: string | null; status: "ACCEPTED" | "DUPLICATE" | "REJECTED"; error?: string }>;
}

const MAX_BATCH = 400;

function uid(): string {
  const id = getFirebase().auth.currentUser?.uid;

  if (!id) {
    throw new StorageError("UNAUTHENTICATED", "Ninguém entrou: os eventos ficam na fila deste navegador");
  }

  return id;
}

export async function sendEventsToFirestore(events: SentEvent[]): Promise<BatchAnswer> {
  const owner = uid();
  const { db } = getFirebase();
  const results: BatchAnswer["results"] = [];

  try {
    for (let start = 0; start < events.length; start += MAX_BATCH) {
      const batch = writeBatch(db);
      const slice = events.slice(start, start + MAX_BATCH);

      slice.forEach((event) => {
        const seconds = event.eventType === "SESSION_FOCUS_TICK" && typeof event.payload.seconds === "number" ? event.payload.seconds : 0;

        batch.set(doc(db, "users", owner, "events", event.id), {
          eventType: event.eventType,
          conceptId: event.conceptId,
          occurredAt: event.occurredAt,
          payload: event.payload,
          // Denormalized so the focus total is one aggregation query (a sum) and not a read of every tick.
          focusSeconds: seconds,
        });
      });

      await batch.commit();
      slice.forEach((event, index) => results.push({ index: start + index, id: event.id, status: "ACCEPTED" }));
    }
  } catch (error) {
    throw toSyncError(error);
  }

  return { accepted: results.length, duplicates: 0, rejected: 0, results };
}

export async function focusTotalFromFirestore(): Promise<number> {
  const owner = uid();
  const { db } = getFirebase();

  try {
    const total = await getAggregateFromServer(query(collection(db, "users", owner, "events"), where("eventType", "==", "SESSION_FOCUS_TICK")), {
      seconds: sum("focusSeconds"),
    });
    const value = total.data().seconds;

    return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  } catch (error) {
    throw toSyncError(error);
  }
}
