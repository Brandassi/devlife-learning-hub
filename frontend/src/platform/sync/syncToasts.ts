import { getSyncStatus, subscribeToSync, subscribeToSyncEvents } from "../../persistence/syncService";
import { notify } from "../notifications/notify";

// Tells an administrator how synchronization went, as it happens. Only what a
// person would want to know: what they asked for, and anything that failed or
// needs their decision. The routine, successful automatic syncs stay silent.
//
// Students never get this: it carries technical detail, and what they hear is
// the plain sentence in the sidebar (studentSyncNotice).
export function startSyncToasts(): () => void {
  return subscribeToSyncEvents((event) => {
    const records = `${event.records} ${event.records === 1 ? "registro" : "registros"}`;

    if (event.outcome === "failed") {
      notify.syncFailure(event.detail ? `Motivo: ${event.detail}. O DevLife tenta de novo sozinho.` : "O DevLife tenta de novo sozinho.");
      return;
    }

    if (event.outcome === "conflict") {
      notify.syncFailure("Os dados do navegador e do MySQL mudaram dos dois lados. Resolva na página Recuperação.");
      return;
    }

    if (event.trigger === "manual" || event.trigger === "conflict" || event.trigger === "restore") {
      const way = event.operation === "pull" ? "Recebido do MySQL" : event.operation === "push" ? "Enviado ao MySQL" : "Em dia com o MySQL";

      notify.syncSuccess(`${way}: ${records}.`);
    }
  });
}

// Everybody, students included, is told once when a note was edited on two devices: it is their own writing and a
// decision only they can make. The wording is plain; nothing technical.
export function startConflictToasts(): () => void {
  let known = getSyncStatus().openConflicts;

  return subscribeToSync(() => {
    const now = getSyncStatus().openConflicts;

    if (now > known) {
      notify.conflictDetected(now);
    }

    known = now;
  });
}
