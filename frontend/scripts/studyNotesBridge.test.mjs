import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  dispatchEvent: () => true,
};

const KEY = "devlife.study_notes.v1";

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const bridge = await vite.ssrLoadModule("/src/services/studyNotesBridge.ts");
const notes = await vite.ssrLoadModule("/src/services/studyNotesService.ts");
const toast = await vite.ssrLoadModule("/src/components/mentorship/bridgeToast.ts");
const scenarios = await vite.ssrLoadModule("/src/data/incidentScenarios.json");
const cardsModule = await vite.ssrLoadModule("/src/data/drillCards.json");
test.after(() => vite.close());
test.beforeEach(() => storage.clear());

const incident = scenarios.default[0];
const card = cardsModule.default[0];

// The shape of a Playbook trap (CommonTrap); the chapters themselves need the whole progress stack.
const trapSample = {
  trapTitle: "Comparar dois Integer usando == em vez de .equals()",
  analogy: "Duas notas de R$ 200 valem o mesmo, mas são papéis diferentes.",
  whatHappens: "Acima de 127 o Java cria objetos separados e == dá falso.",
  badExample: "a == b",
  howToAvoid: "Use .equals().",
};

function firstTrap() {
  return trapSample;
}

test("an incident becomes a War Room title with the ticket, plus the log, the question and the hypothesis", () => {
  const draft = bridge.buildIncidentDraft(incident, "O timeout do parceiro é maior que o do Gateway");

  assert.equal(draft.title, `War Room: Chamado #${incident.ticketNumber} - ${incident.title}`);
  assert.ok(draft.context.startsWith("Log de erro:\n"));
  assert.ok(draft.context.includes(incident.rawLogSnippet.trim().split("\n")[0]));
  assert.ok(draft.context.includes(`Pergunta do chamado: ${incident.question}`));
  assert.ok(draft.context.includes("Hipótese investigada: O timeout do parceiro é maior que o do Gateway"));
  assert.equal(draft.originUrl, `/incidents?incidente=${encodeURIComponent(incident.id)}`);

  const without = bridge.buildIncidentDraft(incident);
  assert.ok(!without.context.includes("Hipótese investigada"));

  const longLog = Array.from({ length: 80 }, (_, i) => `linha ${i}`).join("\n");
  const clipped = bridge.buildIncidentDraft({ ...incident, rawLogSnippet: longLog });
  assert.ok(clipped.context.includes("linha 0") && !clipped.context.includes("linha 79"));
});

test("a Playbook trap becomes its title plus the analogy and why it breaks in production", () => {
  const trap = firstTrap();
  const draft = bridge.buildTrapDraft(trap);

  assert.equal(draft.title, `Playbook: ${trap.trapTitle}`);
  assert.ok(draft.context.includes(`Por que dá ruim em produção: ${trap.whatHappens.trim()}`));
  if (trap.analogy) assert.ok(draft.context.startsWith(`Analogia do dia a dia: ${trap.analogy.trim()}`));
  assert.equal(draft.originUrl, "/playbook");

  const bare = bridge.buildTrapDraft({ trapTitle: "Sem analogia", whatHappens: "Quebra." });
  assert.equal(bare.context, "Por que dá ruim em produção: Quebra.");
});

test("a flashcard becomes a Java title with the snippet and a prompt for the doubt", () => {
  const draft = bridge.buildFlashcardDraft(card);

  assert.equal(draft.title, `Java: ${card.question}`);
  assert.ok(draft.context.startsWith(`Código:\n${card.codeSnippet.trim()}`));
  assert.ok(draft.context.endsWith("Minha dúvida sobre a sintaxe: "), "the cursor lands after the colon");
  assert.equal(draft.originUrl, `/drill-cards?card=${encodeURIComponent(card.id)}`);
});

test("very long titles are clipped, and empty sources do not break the builders", () => {
  const long = bridge.buildFlashcardDraft({ question: "x".repeat(400), codeSnippet: "" });

  assert.ok(long.title.length <= 140);
  assert.ok(long.title.endsWith("…"));
  assert.equal(long.context, "Minha dúvida sobre a sintaxe: ");

  const empty = bridge.buildIncidentDraft({ ticketNumber: "INC-1", title: "T", rawLogSnippet: "  ", question: "" });
  assert.equal(empty.context, "");
});

test("saving writes a PENDING question with a timestamp and its origin under devlife.study_notes.v1", async () => {
  const draft = bridge.buildTrapDraft(firstTrap());
  const { question, created } = await bridge.saveMeetingDraft(draft);

  assert.equal(created, true);
  assert.equal(question.status, "PENDING");
  assert.ok(Date.parse(question.createdAt) > 0);
  assert.equal(question.originUrl, "/playbook");

  const stored = JSON.parse(storage.get(KEY));
  assert.equal(stored.questions.length, 1);
  assert.equal(stored.questions[0].title, draft.title);
  assert.equal(stored.questions[0].status, "PENDING");
  assert.equal(stored.questions[0].originUrl, "/playbook");
  assert.equal((await notes.getQuestions()).length, 1);
});

test("a second click on the same doubt does not add it twice, a different one does", async () => {
  const draft = bridge.buildFlashcardDraft(card);
  const first = await bridge.saveMeetingDraft(draft);
  const again = await bridge.saveMeetingDraft({ ...draft, title: `  ${draft.title.toUpperCase()}  ` });

  assert.equal(again.created, false);
  assert.equal(again.question.id, first.question.id);
  assert.equal((await notes.getQuestions()).length, 1);

  const edited = await bridge.saveMeetingDraft({ ...draft, context: `${draft.context} editado` });
  assert.equal(edited.created, true);
  assert.equal((await notes.getQuestions()).length, 2);

  // Once the first is clarified the same doubt may be raised again.
  await notes.toggleQuestionStatus(first.question.id);
  const resolvedAndBack = await bridge.saveMeetingDraft(draft);
  assert.equal(resolvedAndBack.created, true);
});

test("a blank title is refused, a blank context and a foreign origin are tolerated", async () => {
  await assert.rejects(() => bridge.saveMeetingDraft({ title: "   ", context: "x" }), /título/);
  assert.equal((await notes.getQuestions()).length, 0);

  const blankContext = await bridge.saveMeetingDraft({ title: "Só o título", context: "   " });
  assert.equal(blankContext.question.context, "");

  const foreign = await bridge.saveMeetingDraft({ title: "Origem externa", context: "c", originUrl: "https://evil.example/x" });
  assert.equal(foreign.question.originUrl, undefined);
  const protocolRelative = await bridge.saveMeetingDraft({ title: "Origem relativa ao protocolo", context: "c", originUrl: "//evil.example" });
  assert.equal(protocolRelative.question.originUrl, undefined);
});

test("cancelling saves nothing, and questions added the usual way still work", async () => {
  assert.equal((await notes.getQuestions()).length, 0);
  assert.equal(storage.has(KEY), false);

  const plain = await notes.addQuestion("Dúvida comum", "ctx");
  assert.equal(plain.status, "PENDING");
  assert.equal(plain.originUrl, undefined);
});

test("the toast store shows one message at a time and clears it", () => {
  const seen = [];
  const stop = toast.subscribeToBridgeToast((value) => seen.push(value?.message ?? null));

  toast.showBridgeToast({ message: "Adicionado à sua Pauta de 1:1!", linkTo: "/study-notes", linkLabel: "Ver" });
  toast.showBridgeToast({ message: "Outro", linkTo: "/study-notes", linkLabel: "Ver" });
  toast.dismissBridgeToast();
  stop();

  assert.deepEqual(seen, [null, "Adicionado à sua Pauta de 1:1!", "Outro", null]);
  assert.equal(toast.BRIDGE_TOAST_MS, 4000);

  const ids = [];
  const stopAgain = toast.subscribeToBridgeToast((value) => value && ids.push(value.id));
  toast.showBridgeToast({ message: "a", linkTo: "/", linkLabel: "b" });
  const [id] = ids;
  toast.dismissBridgeToast(id + 99);
  toast.dismissBridgeToast(id);
  stopAgain();
});
