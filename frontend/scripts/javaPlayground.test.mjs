import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const runner = await vite.ssrLoadModule("/src/services/javaRunnerService.ts");
test.after(() => vite.close());

const cards = JSON.parse(await readFile(new URL("../src/data/drillCards.json", import.meta.url), "utf8"));
const stdout = (result) => result.logs.filter((entry) => entry.type === "stdout").map((entry) => entry.text);
const stderr = (result) => result.logs.filter((entry) => entry.type === "stderr").map((entry) => entry.text);

test("println prints literals, numbers and concatenations", () => {
  const result = runner.runJava('System.out.println("Olá");');

  assert.equal(result.output, "Olá");
  assert.equal(result.hasError, false);
  assert.deepEqual(result.logs, [{ type: "stdout", text: "Olá" }]);

  assert.deepEqual(
    stdout(runner.runJava('int a = 7; double b = 2.5; System.out.println("a=" + a + ", b=" + b); System.out.println(a * 2 + 1); System.out.println(1 + 2 + "x" + 1 + 2);')),
    ["a=7, b=2.5", "15", "3x12"],
  );
  assert.deepEqual(stdout(runner.runJava("System.out.println(7 / 2); System.out.println(7 / 2.0); System.out.println(7 % 3); System.out.print(\"a\"); System.out.print(\"b\");")), ["3", "3.5", "1", "ab"]);
  assert.deepEqual(stdout(runner.runJava('System.out.printf("%d itens a %.2f%n", 3, 2.5);')), ["3 itens a 2.50"]);
});

test("size(), length and the basic collections work", () => {
  const code = `
    List<String> nomes = new ArrayList<>();
    nomes.add("Ana"); nomes.add("Bia");
    int[] notas = {7, 8, 10};
    Map<String, Integer> estoque = new HashMap<>();
    estoque.put("teclado", 10);
    Set<String> emails = new HashSet<>();
    emails.add("a@x.com");
    boolean novo = emails.add("a@x.com");
    System.out.println(nomes.size() + " " + notas.length + " " + estoque.getOrDefault("mouse", 0) + " " + novo);
    System.out.println(nomes + " " + estoque);
    System.out.println("java".equals("java") + " " + "abc".length() + " " + Arrays.toString(notas));
  `;

  assert.deepEqual(stdout(runner.runJava(code)), ["2 3 0 false", "[Ana, Bia] {teclado=10}", "true 3 [7, 8, 10]"]);
});

test("loops: indexed for, for-each, while, do-while, break and continue", () => {
  assert.deepEqual(stdout(runner.runJava("for (int i = 0; i < 3; i++) { System.out.println(\"i=\" + i); }")), ["i=0", "i=1", "i=2"]);
  assert.deepEqual(stdout(runner.runJava('List<String> l = List.of("A", "B"); for (String s : l) System.out.println(s);')), ["A", "B"]);
  assert.deepEqual(stdout(runner.runJava("int n = 0; while (n < 2) { n++; } do { n += 10; } while (n < 5); System.out.println(n);")), ["12"]);
  assert.deepEqual(
    stdout(runner.runJava("for (int i = 0; i < 6; i++) { if (i == 1) continue; if (i == 4) break; System.out.println(i); }")),
    ["0", "2", "3"],
  );
  assert.deepEqual(stdout(runner.runJava("int total = 0; for (int i = 1; i <= 4; i++) total += i; System.out.println(total);")), ["10"]);
});

test("a division by zero ends in ArithmeticException on stderr with hasError", () => {
  const result = runner.runJava('System.out.println("antes"); int x = 10 / 0; System.out.println("depois");');

  assert.equal(result.hasError, true);
  assert.deepEqual(stdout(result), ["antes"]);
  assert.match(stderr(result)[0], /Exception in thread "main" java\.lang\.ArithmeticException: \/ by zero/);
  assert.ok(result.output.includes("antes") && !result.output.includes("depois"));
});

test("didactic exceptions: NullPointerException, IndexOutOfBounds, NumberFormat, immutability", () => {
  const npe = runner.runJava('String s = null; System.out.println(s.length());');
  assert.equal(npe.hasError, true);
  assert.match(stderr(npe)[0], /java\.lang\.NullPointerException: Cannot invoke "String\.length\(\)" because "s" is null/);

  const unboxing = runner.runJava("Integer a = null; int b = a;");
  assert.match(stderr(unboxing)[0], /NullPointerException/);

  const list = runner.runJava('List<String> l = new ArrayList<>(); l.add("x"); System.out.println(l.get(3));');
  assert.match(stderr(list)[0], /java\.lang\.IndexOutOfBoundsException: Index 3 out of bounds for length 1/);

  const array = runner.runJava("int[] a = new int[2]; a[2] = 1;");
  assert.match(stderr(array)[0], /ArrayIndexOutOfBoundsException: Index 2 out of bounds for length 2/);

  assert.match(stderr(runner.runJava('int n = Integer.parseInt("abc");'))[0], /NumberFormatException: For input string: "abc"/);
  assert.match(stderr(runner.runJava('List<String> l = List.of("A"); l.add("B");'))[0], /UnsupportedOperationException/);
});

test("try/catch/finally catches by type and always runs finally", () => {
  const code = `
    try {
      int r = 10 / 0;
      System.out.println("nunca");
    } catch (ArithmeticException e) {
      System.out.println("Divisão inválida: " + e.getMessage());
    } finally {
      System.out.println("Sempre executa");
    }
    try {
      String s = null;
      s.length();
    } catch (IllegalStateException | RuntimeException e) {
      System.out.println("capturada: " + e.getClass());
    }
  `;
  const first = runner.runJava(code.split("try {")[0] + "try {" + code.split("try {")[1]);

  assert.deepEqual(stdout(first).slice(0, 2), ["Divisão inválida: / by zero", "Sempre executa"]);

  assert.deepEqual(
    stdout(runner.runJava('try { throw new IllegalArgumentException("ruim"); } catch (Exception e) { System.out.println(e.getMessage()); } finally { System.out.println("fim"); }')),
    ["ruim", "fim"],
  );

  const uncaught = runner.runJava('try { int x = 1 / 0; } catch (NullPointerException e) { System.out.println("não"); } finally { System.out.println("fim"); }');
  assert.deepEqual(stdout(uncaught), ["fim"]);
  assert.equal(uncaught.hasError, true);
});

test("the simulated time is deterministic and plausible", () => {
  const a = runner.runJava('System.out.println("x");');
  const b = runner.runJava('System.out.println("x");');

  assert.equal(a.executionTimeMs, b.executionTimeMs);
  assert.ok(a.executionTimeMs >= 1 && a.executionTimeMs <= 60);
  assert.notEqual(runner.runJava('System.out.println("y");').executionTimeMs, a.executionTimeMs);
});

test("code that needs real Java falls back to the card's console, then to the literals", () => {
  const fragment = 'int resultado = 10 / divisor;\nSystem.out.println(resultado);';
  const fromCard = runner.runJava(fragment, { id: "exceptions-try-catch-finally" });

  assert.deepEqual(stdout(fromCard), ["Divisão inválida: / by zero", "Sempre executa"]);
  assert.equal(fromCard.hasError, false);

  const threads = 'new Thread(() -> System.out.println("rodando")).start();';
  assert.deepEqual(stdout(runner.runJava(threads)), ["rodando"], "the literal it prints");
  assert.ok(runner.runJava("new Thread(() -> work()).start();").output.length > 0, "never an empty console");
  assert.deepEqual(stdout(runner.runJava('record P(int x) {}\nSystem.out.println("ok");')), ["ok"]);

  assert.deepEqual(runner.runJava(threads), runner.runJava(threads), "deterministic");
});

test("an infinite loop is stopped instead of hanging", () => {
  const result = runner.runJava("while (true) { }");

  assert.ok(result.executionTimeMs > 0);
  assert.equal(typeof result.output, "string");
});

test("every Drill Card has a valid simulated console", () => {
  assert.ok(cards.length >= 12);

  for (const card of cards) {
    const result = runner.runJava(card.codeSnippet, { id: card.id });

    assert.equal(typeof result.output, "string", card.id);
    assert.ok(result.output.trim().length > 0, `${card.id} has an empty console`);
    assert.ok(result.executionTimeMs > 0, card.id);
    assert.ok(result.logs.length > 0 && result.logs.every((entry) => (entry.type === "stdout" || entry.type === "stderr") && typeof entry.text === "string"), card.id);
    assert.equal(result.hasError, result.logs.some((entry) => entry.type === "stderr"), card.id);
    assert.ok(runner.hasCuratedConsole(card.id), `${card.id} has no curated console`);
    assert.deepEqual(runner.runJava(card.codeSnippet, { id: card.id }), result, `${card.id} is not deterministic`);
  }
});

test("the cards whose code the interpreter can run show what it prints", () => {
  const byId = (id) => cards.find((card) => card.id === id);

  assert.deepEqual(stdout(runner.runJava(byId("syntax-array-init").codeSnippet, { id: "syntax-array-init" })), ["3"]);
  assert.deepEqual(
    stdout(runner.runJava(byId("control-for-vs-foreach").codeSnippet, { id: "control-for-vs-foreach" })),
    ["0 - Ana", "1 - Bia", "2 - Caio", "Ana", "Bia", "Caio"],
  );
  assert.deepEqual(stdout(runner.runJava(byId("collections-list-vs-arraylist").codeSnippet, { id: "collections-list-vs-arraylist" })), ["Ana", "Bia"]);

  const unchecked = runner.runJava(byId("exceptions-checked-vs-unchecked").codeSnippet, { id: "exceptions-checked-vs-unchecked" });
  assert.equal(unchecked.hasError, true);
  assert.match(stderr(unchecked)[0], /IllegalArgumentException: valor inválido/);
});
