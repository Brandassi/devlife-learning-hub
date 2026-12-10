// A small, didactic Java runner: it interprets the statement subset that appears in the Drill Cards
// (declarations, println, loops, lists, maps, sets, arrays, try/catch, the usual exceptions) and falls back
// to a deterministic, per-card console for snippets that need real Java (classes, records, I/O, threads).
// Nothing here runs Java: the console is always a simulation.

export interface JavaRunResult {
  output: string;
  executionTimeMs: number;
  hasError: boolean;
  logs: Array<{ type: "stdout" | "stderr"; text: string }>;
}

export interface JavaRunOptions {
  // The id of the card the snippet comes from; selects its curated console when the code cannot be interpreted.
  id?: string;
}

// ---------------------------------------------------------------------------------------------------------------
// Values

class JDouble {
  readonly v: number;

  constructor(v: number) {
    this.v = v;
  }
}

class JChar {
  readonly c: string;

  constructor(c: string) {
    this.c = c;
  }
}

class JArray {
  readonly items: Value[];

  constructor(items: Value[]) {
    this.items = items;
  }
}

class JList {
  readonly items: Value[];
  readonly immutable: boolean;

  constructor(items: Value[], immutable = false) {
    this.items = items;
    this.immutable = immutable;
  }
}

class JSet {
  readonly items: Value[];

  constructor(items: Value[]) {
    this.items = items;
  }
}

class JMap {
  readonly entries: Array<[Value, Value]> = [];
}

class UnsupportedJava extends Error {}

class JavaException extends Error {
  readonly type: string;
  readonly detail?: string;

  constructor(type: string, detail?: string) {
    super(detail ? `${type}: ${detail}` : type);
    this.type = type;
    this.detail = detail;
  }
}

type Value = number | string | boolean | null | JDouble | JChar | JArray | JList | JSet | JMap | JavaException;

class ControlFlow extends Error {
  readonly kind: "break" | "continue" | "return";

  constructor(kind: "break" | "continue" | "return") {
    super(kind);
    this.kind = kind;
  }
}

const JAVA_PACKAGES: Record<string, string> = {
  NullPointerException: "java.lang",
  ArithmeticException: "java.lang",
  IndexOutOfBoundsException: "java.lang",
  ArrayIndexOutOfBoundsException: "java.lang",
  StringIndexOutOfBoundsException: "java.lang",
  IllegalArgumentException: "java.lang",
  IllegalStateException: "java.lang",
  NumberFormatException: "java.lang",
  UnsupportedOperationException: "java.lang",
  ClassCastException: "java.lang",
  RuntimeException: "java.lang",
  Exception: "java.lang",
  NegativeArraySizeException: "java.lang",
  ConcurrentModificationException: "java.util",
};

const EXCEPTION_PARENT: Record<string, string> = {
  ArrayIndexOutOfBoundsException: "IndexOutOfBoundsException",
  StringIndexOutOfBoundsException: "IndexOutOfBoundsException",
  NumberFormatException: "IllegalArgumentException",
  IndexOutOfBoundsException: "RuntimeException",
  NullPointerException: "RuntimeException",
  ArithmeticException: "RuntimeException",
  IllegalArgumentException: "RuntimeException",
  IllegalStateException: "RuntimeException",
  UnsupportedOperationException: "RuntimeException",
  ClassCastException: "RuntimeException",
  NegativeArraySizeException: "RuntimeException",
  ConcurrentModificationException: "RuntimeException",
  RuntimeException: "Exception",
  Exception: "Throwable",
};

function isInstanceOf(type: string, target: string): boolean {
  for (let current: string | undefined = type; current; current = EXCEPTION_PARENT[current]) {
    if (current === target) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// Tokens

type TokenKind = "num" | "str" | "chr" | "id" | "op" | "eof";

interface Token {
  kind: TokenKind;
  text: string;
}

const OPERATORS = [
  ">>>=", "<<=", ">>=", ">>>", "->", "::", "++", "--", "+=", "-=", "*=", "/=", "%=", "==", "!=", "<=", ">=", "&&", "||",
  "<<", ">>", "+", "-", "*", "/", "%", "=", "<", ">", "!", "?", ":", ";", ",", ".", "(", ")", "[", "]", "{", "}", "&", "|", "^", "@",
];

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", "0": "\0", "\\": "\\", '"': '"', "'": "'", b: "\b", f: "\f" };

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;

  while (index < source.length) {
    const char = source[index];

    if (/\s/.test(char)) {
      index += 1;
    } else if (source.startsWith("//", index)) {
      while (index < source.length && source[index] !== "\n") index += 1;
    } else if (source.startsWith("/*", index)) {
      const end = source.indexOf("*/", index + 2);
      index = end < 0 ? source.length : end + 2;
    } else if (char === '"' || char === "'") {
      let text = "";
      index += 1;
      while (index < source.length && source[index] !== char) {
        if (source[index] === "\n") throw new UnsupportedJava("unterminated literal");
        if (source[index] === "\\") {
          index += 1;
          text += ESCAPES[source[index]] ?? source[index];
        } else {
          text += source[index];
        }
        index += 1;
      }
      if (index >= source.length) throw new UnsupportedJava("unterminated literal");
      index += 1;
      tokens.push({ kind: char === '"' ? "str" : "chr", text });
    } else if (/[0-9]/.test(char) || (char === "." && /[0-9]/.test(source[index + 1] ?? ""))) {
      const match = /^(?:0[xX][0-9a-fA-F_]+|[0-9][0-9_]*\.?[0-9_]*(?:[eE][+-]?[0-9]+)?|\.[0-9]+)[lLfFdD]?/.exec(source.slice(index));
      if (!match) throw new UnsupportedJava("number");
      tokens.push({ kind: "num", text: match[0] });
      index += match[0].length;
    } else if (/[A-Za-z_$]/.test(char)) {
      const match = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(source.slice(index));
      tokens.push({ kind: "id", text: match![0] });
      index += match![0].length;
    } else {
      const operator = OPERATORS.find((candidate) => source.startsWith(candidate, index));
      if (!operator) throw new UnsupportedJava(`character ${char}`);
      tokens.push({ kind: "op", text: operator });
      index += operator.length;
    }
  }

  tokens.push({ kind: "eof", text: "" });
  return tokens;
}

// ---------------------------------------------------------------------------------------------------------------
// Interpreter

interface Variable {
  value: Value;
  type: string;
}

const PRIMITIVES = new Set(["int", "long", "short", "byte", "double", "float", "boolean", "char"]);
const MAX_STEPS = 20000;
const MAX_OUTPUT_LINES = 500;

type Logs = JavaRunResult["logs"];

class Interpreter {
  private position = 0;
  private scopes: Array<Map<string, Variable>> = [new Map()];
  private steps = 0;
  private pendingLine = "";
  // While parsing without executing (a skipped branch, a loop body being scanned), side effects are off.
  private live = true;

  private readonly tokens: Token[];
  readonly logs: Logs;

  constructor(tokens: Token[], logs: Logs) {
    this.tokens = tokens;
    this.logs = logs;
  }

  // --- token helpers -----------------------------------------------------------------------------------------

  private get current(): Token {
    return this.tokens[this.position];
  }

  private kind(): TokenKind {
    return this.tokens[this.position].kind;
  }

  private peek(offset = 1): Token {
    return this.tokens[Math.min(this.position + offset, this.tokens.length - 1)];
  }

  private is(text: string, offset = 0): boolean {
    const token = this.peek(offset);
    return (token.kind === "op" || token.kind === "id") && token.text === text;
  }

  private accept(text: string): boolean {
    if (this.is(text)) {
      this.position += 1;
      return true;
    }
    return false;
  }

  private expect(text: string): void {
    if (!this.accept(text)) throw new UnsupportedJava(`expected ${text}`);
  }

  private identifier(): string {
    const token = this.current;
    if (token.kind !== "id") throw new UnsupportedJava("identifier expected");
    this.position += 1;
    return token.text;
  }

  private tick(): void {
    this.steps += 1;
    if (this.steps > MAX_STEPS) throw new UnsupportedJava("too many steps");
  }

  // --- program -----------------------------------------------------------------------------------------------

  run(): void {
    // A class with a main method: run its body.
    const mainAt = this.tokens.findIndex(
      (token, i) => token.text === "main" && this.tokens[i - 1]?.text === "void" && this.tokens[i + 1]?.text === "(",
    );

    if (mainAt >= 0) {
      let cursor = mainAt + 1;
      while (this.tokens[cursor] && this.tokens[cursor].text !== "{") cursor += 1;
      this.position = cursor;
      this.block();
      this.flush();
      return;
    }

    while (this.kind() !== "eof") this.statement();
    this.flush();
  }

  flush(): void {
    if (this.pendingLine) {
      this.emit("stdout", this.pendingLine);
      this.pendingLine = "";
    }
  }

  private emit(type: "stdout" | "stderr", text: string): void {
    if (this.logs.length >= MAX_OUTPUT_LINES) throw new UnsupportedJava("too much output");
    this.logs.push({ type, text });
  }

  private print(text: string, newline: boolean, stream: "stdout" | "stderr"): void {
    if (!this.live) return;

    if (stream === "stderr") {
      this.emit("stderr", text);
      return;
    }

    const lines = (this.pendingLine + text).split("\n");
    this.pendingLine = lines.pop() ?? "";
    for (const line of lines) this.emit("stdout", line);
    if (newline) {
      this.emit("stdout", this.pendingLine);
      this.pendingLine = "";
    }
  }

  // --- scopes ------------------------------------------------------------------------------------------------

  private lookup(name: string): Variable {
    for (let i = this.scopes.length - 1; i >= 0; i -= 1) {
      const found = this.scopes[i].get(name);
      if (found) return found;
    }
    throw new UnsupportedJava(`unknown name ${name}`);
  }

  private declare(name: string, value: Value, type: string): void {
    this.scopes[this.scopes.length - 1].set(name, { value, type });
  }

  private withScope<T>(body: () => T): T {
    this.scopes.push(new Map());
    try {
      return body();
    } finally {
      this.scopes.pop();
    }
  }

  // --- statements --------------------------------------------------------------------------------------------

  private block(): void {
    this.expect("{");
    this.withScope(() => {
      while (!this.is("}")) {
        if (this.kind() === "eof") throw new UnsupportedJava("missing }");
        this.statement();
      }
    });
    this.expect("}");
  }

  // Skips one statement without running it (the branch not taken).
  private skip(): void {
    const wasLive = this.live;
    this.live = false;
    try {
      this.statement();
    } finally {
      this.live = wasLive;
    }
  }

  private statement(): void {
    this.tick();
    const token = this.current;

    if (token.text === ";" && token.kind === "op") {
      this.position += 1;
    } else if (this.is("{")) {
      if (this.live) this.block();
      else this.skipBraces();
    } else if (token.kind === "id" && this.isDeclaration()) {
      this.declaration();
    } else if (token.kind === "id" && token.text === "if") {
      this.ifStatement();
    } else if (token.kind === "id" && token.text === "for") {
      this.forStatement();
    } else if (token.kind === "id" && token.text === "while") {
      this.whileStatement();
    } else if (token.kind === "id" && token.text === "do") {
      this.doWhileStatement();
    } else if (token.kind === "id" && token.text === "try") {
      this.tryStatement();
    } else if (token.kind === "id" && token.text === "throw") {
      this.position += 1;
      const thrown = this.expression();
      this.expect(";");
      if (this.live) throw thrown instanceof JavaException ? thrown : new UnsupportedJava("throw");
    } else if (token.kind === "id" && (token.text === "break" || token.text === "continue")) {
      this.position += 1;
      this.expect(";");
      if (this.live) throw new ControlFlow(token.text as "break" | "continue");
    } else if (token.kind === "id" && token.text === "return") {
      this.position += 1;
      if (!this.is(";")) this.expression();
      this.expect(";");
      if (this.live) throw new ControlFlow("return");
    } else if (
      token.kind === "id" &&
      ["class", "interface", "enum", "record", "switch", "public", "private", "protected", "static", "abstract", "import", "package", "synchronized", "assert"].includes(token.text)
    ) {
      throw new UnsupportedJava(token.text);
    } else {
      this.expression();
      this.expect(";");
    }
  }

  private skipBraces(): void {
    let depth = 0;
    do {
      if (this.is("{")) depth += 1;
      if (this.is("}")) depth -= 1;
      if (this.kind() === "eof") throw new UnsupportedJava("missing }");
      this.position += 1;
    } while (depth > 0);
  }

  // Type followed by a name followed by "=", ";", "," or ":" (for-each).
  private isDeclaration(): boolean {
    const start = this.position;
    try {
      if (this.current.text === "final") this.position += 1;
      const type = this.tryType();
      return type !== null && this.kind() === "id" && ["=", ";", ",", ":"].includes(this.peek().text) && !this.isKeyword(this.current.text);
    } finally {
      this.position = start;
    }
  }

  private isKeyword(text: string): boolean {
    return ["new", "return", "throw", "else", "instanceof"].includes(text);
  }

  private tryType(): string | null {
    if (this.kind() !== "id" || this.isKeyword(this.current.text)) return null;
    let name = this.identifier();

    while (this.is(".") && this.peek().kind === "id") {
      this.position += 1;
      name += `.${this.identifier()}`;
    }

    if (this.is("<")) {
      let depth = 0;
      do {
        if (this.is("<")) depth += 1;
        else if (this.is(">")) depth -= 1;
        else if (this.is(">>")) depth -= 2;
        else if (!(this.kind() === "id" || this.is(",") || this.is("?") || this.is(".") || this.is("[") || this.is("]"))) return null;
        this.position += 1;
      } while (depth > 0 && this.kind() !== "eof");
      if (depth !== 0) return null;
    }

    while (this.is("[") && this.is("]", 1)) {
      this.position += 2;
      name += "[]";
    }

    return name;
  }

  private declaration(): void {
    this.accept("final");
    const type = this.tryType() as string;

    do {
      const name = this.identifier();
      let value: Value = defaultValue(type);

      if (this.accept("=")) {
        value = this.is("{") ? this.arrayInitializer(type) : this.expression();
        if (this.live) value = this.coerce(type, value, name);
      }

      if (this.live) this.declare(name, value, type);
    } while (this.accept(","));

    this.expect(";");
  }

  // Assigning to a declared type: widening, unboxing null, int -> double.
  private coerce(type: string, value: Value, name: string): Value {
    if (PRIMITIVES.has(type) && value === null) {
      const wrapper = { int: "Integer", long: "Long", double: "Double", boolean: "Boolean", char: "Character", float: "Float", short: "Short", byte: "Byte" }[type] ?? type;
      throw new JavaException("NullPointerException", `Cannot invoke "java.lang.${wrapper}.${type}Value()" because "${name}" is null`);
    }
    if ((type === "double" || type === "float" || type === "Double") && typeof value === "number") return new JDouble(value);
    if (type === "int" && value instanceof JChar) return value.c.charCodeAt(0);
    return value;
  }

  private arrayInitializer(type: string): Value {
    this.expect("{");
    const items: Value[] = [];
    const elementType = type.replace(/\[\]$/, "");

    while (!this.is("}")) {
      const item = this.is("{") ? this.arrayInitializer(elementType) : this.expression();
      items.push(this.live ? this.coerce(elementType, item, "elemento") : item);
      if (!this.accept(",")) break;
    }

    this.expect("}");
    return new JArray(items);
  }

  private ifStatement(): void {
    this.position += 1;
    this.expect("(");
    const condition = this.expression();
    this.expect(")");
    const taken = this.live && condition === true;

    if (taken) this.statement();
    else this.skip();

    if (this.accept("else")) {
      if (!taken && this.live) this.statement();
      else this.skip();
    }
  }

  // Runs `body` once per iteration; the body is re-read from the same tokens each time.
  private loop(condition: () => boolean, update: (() => void) | null, bodyStart: number): void {
    for (;;) {
      this.tick();
      this.position = bodyStart;
      const goOn = condition();
      this.position = bodyStart;
      if (!goOn) {
        this.skip();
        return;
      }
      try {
        this.statement();
      } catch (error) {
        if (error instanceof ControlFlow && error.kind === "break") {
          this.position = bodyStart;
          this.skip();
          return;
        }
        if (!(error instanceof ControlFlow && error.kind === "continue")) throw error;
        this.position = bodyStart;
        this.skip();
      }
      update?.();
    }
  }

  private whileStatement(): void {
    this.position += 1;
    this.expect("(");
    const conditionStart = this.position;
    this.expression();
    this.expect(")");

    if (!this.live) {
      this.skip();
      return;
    }

    this.withScope(() => {
      this.loop(
        () => {
          this.position = conditionStart;
          const result = this.expression();
          this.expect(")");
          return result === true;
        },
        null,
        this.position,
      );
    });
  }

  private doWhileStatement(): void {
    this.position += 1;
    const bodyStart = this.position;

    if (!this.live) {
      this.skip();
      this.expect("while");
      this.expect("(");
      this.expression();
      this.expect(")");
      this.expect(";");
      return;
    }

    for (;;) {
      this.tick();
      this.position = bodyStart;
      let broke = false;
      try {
        this.statement();
      } catch (error) {
        if (error instanceof ControlFlow && error.kind === "break") broke = true;
        else if (!(error instanceof ControlFlow && error.kind === "continue")) throw error;
        this.position = bodyStart;
        this.skip();
      }
      this.expect("while");
      this.expect("(");
      const again = this.expression();
      this.expect(")");
      this.expect(";");
      if (broke || again !== true) return;
    }
  }

  private forStatement(): void {
    this.position += 1;
    this.expect("(");

    // for (Type name : iterable)
    const start = this.position;
    if (this.isDeclaration()) {
      this.accept("final");
      const type = this.tryType() as string;
      const name = this.identifier();

      if (this.accept(":")) {
        const iterable = this.expression();
        this.expect(")");
        const bodyStart = this.position;

        if (!this.live) {
          this.skip();
          return;
        }

        const items = iterableItems(iterable);
        this.withScope(() => {
          for (const item of items) {
            this.tick();
            this.scopes[this.scopes.length - 1].set(name, { value: this.coerce(type, item, name), type });
            this.position = bodyStart;
            try {
              this.statement();
            } catch (error) {
              if (error instanceof ControlFlow && error.kind === "break") break;
              if (!(error instanceof ControlFlow && error.kind === "continue")) throw error;
            }
          }
        });
        this.position = bodyStart;
        this.skip();
        return;
      }
      this.position = start;
    }

    if (!this.live) {
      let depth = 1;
      while (depth > 0) {
        if (this.is("(")) depth += 1;
        if (this.is(")")) depth -= 1;
        if (this.kind() === "eof") throw new UnsupportedJava("for");
        this.position += 1;
      }
      this.skip();
      return;
    }

    this.withScope(() => {
      if (!this.is(";")) {
        if (this.isDeclaration()) this.declarationNoSemicolon();
        else this.expressionList();
      }
      this.expect(";");
      const conditionStart = this.position;
      while (!this.is(";")) this.position += 1;
      this.expect(";");
      const updateStart = this.position;
      let depth = 1;
      while (depth > 0) {
        if (this.is("(")) depth += 1;
        if (this.is(")")) depth -= 1;
        if (this.kind() === "eof") throw new UnsupportedJava("for");
        this.position += 1;
      }
      const bodyStart = this.position;
      const hasCondition = this.tokens[conditionStart].text !== ";";

      this.loop(
        () => {
          if (!hasCondition) return true;
          this.position = conditionStart;
          return this.expression() === true;
        },
        () => {
          this.position = updateStart;
          if (!this.is(")")) this.expressionList();
        },
        bodyStart,
      );
    });
  }

  private declarationNoSemicolon(): void {
    this.accept("final");
    const type = this.tryType() as string;

    do {
      const name = this.identifier();
      let value: Value = defaultValue(type);
      if (this.accept("=")) value = this.coerce(type, this.expression(), name);
      this.declare(name, value, type);
    } while (this.accept(","));
  }

  private expressionList(): void {
    do this.expression();
    while (this.accept(","));
  }

  private tryStatement(): void {
    this.position += 1;
    if (this.is("(")) throw new UnsupportedJava("try-with-resources");

    const live = this.live;
    let pending: unknown = null;
    const tryStart = this.position;

    try {
      if (live) this.block();
      else this.skipBraces();
    } catch (error) {
      pending = error;
      this.position = tryStart;
      this.live = false;
      try {
        this.skipBraces();
      } finally {
        this.live = live;
      }
    }

    let handled = false;

    while (this.is("catch")) {
      this.position += 1;
      this.expect("(");
      this.accept("final");
      const types = [this.identifier()];
      while (this.accept("|")) types.push(this.identifier());
      const name = this.identifier();
      this.expect(")");

      const matches = pending instanceof JavaException && !handled && types.some((type) => isInstanceOf((pending as JavaException).type, type));

      if (matches && live) {
        handled = true;
        const caught = pending as JavaException;
        this.withScope(() => {
          this.declare(name, caught, "Exception");
          pending = null;
          try {
            this.block();
          } catch (error) {
            pending = error;
          }
        });
        if (pending === null) continue;
        // The handler threw: skip the remaining handlers, run finally, rethrow.
        handled = true;
        continue;
      }

      const wasLive = this.live;
      this.live = false;
      try {
        this.skipBraces();
      } finally {
        this.live = wasLive;
      }
    }

    if (this.accept("finally")) {
      if (live) {
        try {
          this.block();
        } catch (error) {
          pending = error;
        }
      } else {
        this.skipBraces();
      }
    }

    if (pending) throw pending;
  }

  // --- expressions -------------------------------------------------------------------------------------------

  private expression(): Value {
    return this.assignment();
  }

  private assignment(): Value {
    const start = this.position;

    if (this.kind() === "id" && !this.isKeyword(this.current.text)) {
      const target = this.assignmentTarget();

      if (target && ["=", "+=", "-=", "*=", "/=", "%="].includes(this.current.text) && this.kind() === "op") {
        const operator = this.current.text;
        this.position += 1;
        const right = this.is("{") ? this.arrayInitializer(target.type) : this.assignment();
        if (!this.live) return null;
        const old = target.get();
        const next = operator === "=" ? right : binary(operator.slice(0, -1), old, right);
        target.set(this.coerce(target.type, next, target.name));
        return target.get();
      }

      this.position = start;
    }

    return this.ternary();
  }

  private assignmentTarget(): { name: string; type: string; get: () => Value; set: (value: Value) => void } | null {
    const name = this.current.text;
    this.position += 1;

    if (this.is("[")) {
      // arr[i] = ...
      this.position += 1;
      const indexValue = this.expression();
      this.expect("]");
      if (!this.live) return { name, type: "int", get: () => null, set: () => undefined };
      const variable = this.lookupSafe(name);
      if (!variable) return null;
      const array = variable.value;
      if (!(array instanceof JArray)) return null;
      const index = toIndex(indexValue);
      return {
        name,
        type: variable.type.replace(/\[\]$/, ""),
        get: () => array.items[checkIndex(array.items.length, index, "array")] ?? null,
        set: (value) => {
          array.items[checkIndex(array.items.length, index, "array")] = value;
        },
      };
    }

    if (this.is(".")) return null;
    const variable = this.lookupSafe(name);
    if (!variable) {
      if (!this.live) return { name, type: "int", get: () => null, set: () => undefined };
      return null;
    }
    return { name, type: variable.type, get: () => variable.value, set: (value) => { variable.value = value; } };
  }

  private lookupSafe(name: string): Variable | null {
    try {
      return this.lookup(name);
    } catch {
      return null;
    }
  }

  private ternary(): Value {
    const condition = this.binaryExpression(0);

    if (this.accept("?")) {
      const whenTrue = this.assignment();
      this.expect(":");
      const whenFalse = this.assignment();
      return condition === true ? whenTrue : whenFalse;
    }

    return condition;
  }

  private static readonly LEVELS: string[][] = [
    ["||"],
    ["&&"],
    ["==", "!="],
    ["<", ">", "<=", ">="],
    ["+", "-"],
    ["*", "/", "%"],
  ];

  private binaryExpression(level: number): Value {
    if (level >= Interpreter.LEVELS.length) return this.unary();

    let left = this.binaryExpression(level + 1);

    while (this.kind() === "op" && Interpreter.LEVELS[level].includes(this.current.text)) {
      const operator = this.current.text;
      this.position += 1;
      const right = this.binaryExpression(level + 1);
      left = this.live ? binary(operator, left, right) : null;
    }

    return left;
  }

  private unary(): Value {
    if (this.kind() === "op") {
      if (this.accept("!")) {
        const value = this.unary();
        return this.live ? value !== true : null;
      }
      if (this.accept("-")) {
        const value = this.unary();
        if (!this.live) return null;
        return value instanceof JDouble ? new JDouble(-value.v) : -asNumber(value);
      }
      if (this.accept("+")) return this.unary();
      if (this.is("++") || this.is("--")) {
        const operator = this.current.text;
        this.position += 1;
        const name = this.identifier();
        if (!this.live) return null;
        const variable = this.lookup(name);
        variable.value = binary(operator === "++" ? "+" : "-", variable.value, 1);
        return variable.value;
      }
      // Casts: (int) x, (double) x
      if (this.is("(") && this.peek().kind === "id" && PRIMITIVES.has(this.peek().text) && this.is(")", 2)) {
        const type = this.peek().text;
        this.position += 3;
        const value = this.unary();
        return this.live ? cast(type, value) : null;
      }
    }

    return this.postfix();
  }

  private postfix(): Value {
    let value = this.primary();

    for (;;) {
      if (this.is(".")) {
        this.position += 1;
        const member = this.identifier();

        if (this.is("(")) {
          const receiver = this.lastIdentifier;
          const args = this.arguments();
          value = this.live ? this.callMethod(value, member, args, receiver) : null;
        } else if (member === "length" && value instanceof JArray) {
          value = value.items.length;
        } else if (this.live) {
          throw new UnsupportedJava(`field ${member}`);
        }
      } else if (this.is("[")) {
        this.position += 1;
        const index = this.expression();
        this.expect("]");
        if (this.live) {
          if (!(value instanceof JArray)) throw this.nullOrUnsupported(value);
          value = value.items[checkIndex(value.items.length, toIndex(index), "array")];
        }
      } else if (this.kind() === "op" && (this.current.text === "++" || this.current.text === "--") && this.lastIdentifier) {
        const operator = this.current.text;
        this.position += 1;
        if (this.live) {
          const variable = this.lookup(this.lastIdentifier);
          const old = variable.value;
          variable.value = binary(operator === "++" ? "+" : "-", old, 1);
          value = old;
        }
      } else {
        return value;
      }
    }
  }

  private lastIdentifier: string | null = null;

  private nullOrUnsupported(value: Value): Error {
    return value === null ? new JavaException("NullPointerException") : new UnsupportedJava("type");
  }

  private arguments(): Value[] {
    this.expect("(");
    const args: Value[] = [];

    while (!this.is(")")) {
      args.push(this.expression());
      if (!this.accept(",")) break;
    }

    this.expect(")");
    return args;
  }

  private primary(): Value {
    const token = this.current;
    this.lastIdentifier = null;

    if (token.kind === "num") {
      this.position += 1;
      return parseNumber(token.text);
    }
    if (token.kind === "str") {
      this.position += 1;
      return token.text;
    }
    if (token.kind === "chr") {
      this.position += 1;
      return new JChar(token.text);
    }
    if (this.accept("(")) {
      const value = this.expression();
      this.expect(")");
      return value;
    }
    if (token.kind !== "id") throw new UnsupportedJava(`token ${token.text}`);

    if (token.text === "true" || token.text === "false") {
      this.position += 1;
      return token.text === "true";
    }
    if (token.text === "null") {
      this.position += 1;
      return null;
    }
    if (token.text === "new") return this.creation();

    // Static calls and well-known fields: System.out.println, Math.max, List.of, ...
    const name = this.identifier();

    if (this.is(".")) {
      const staticResult = this.staticMember(name);
      if (staticResult !== NOT_STATIC) return staticResult as Value;
    }

    if (this.is("(")) throw new UnsupportedJava(`method ${name}`);

    if (!this.live) return null;
    const variable = this.lookup(name);
    this.lastIdentifier = name;
    return variable.value;
  }

  private staticMember(owner: string): Value | typeof NOT_STATIC {
    const known = ["System", "Math", "List", "Arrays", "String", "Integer", "Double", "Long", "Objects", "Set", "Map", "Boolean", "Character", "Collections"];

    if (!known.includes(owner) || this.lookupSafe(owner)) return NOT_STATIC;

    this.expect(".");

    if (owner === "System") {
      const stream = this.identifier() === "err" ? "stderr" : "stdout";
      this.expect(".");
      const method = this.identifier();
      const args = this.arguments();
      if (!this.live) return null;

      if (method === "println") this.print(args.length ? javaString(args[0]) : "", true, stream);
      else if (method === "print") this.print(javaString(args[0]), false, stream);
      else if (method === "printf" || method === "format") this.print(formatJava(args), false, stream);
      else throw new UnsupportedJava(`System.${stream}.${method}`);
      return null;
    }

    const member = this.identifier();

    if (!this.is("(")) {
      if (!this.live) return null;
      if (owner === "Integer" && member === "MAX_VALUE") return 2147483647;
      if (owner === "Integer" && member === "MIN_VALUE") return -2147483648;
      throw new UnsupportedJava(`${owner}.${member}`);
    }

    const args = this.arguments();
    return this.live ? staticCall(owner, member, args) : null;
  }

  private creation(): Value {
    this.expect("new");
    let name = this.identifier();
    while (this.is(".")) {
      this.position += 1;
      name += `.${this.identifier()}`;
    }
    if (this.is("<")) {
      let depth = 0;
      do {
        if (this.is("<")) depth += 1;
        if (this.is(">")) depth -= 1;
        if (this.kind() === "eof") throw new UnsupportedJava("generics");
        this.position += 1;
      } while (depth > 0);
    }

    if (this.is("[")) {
      const sizes: Value[] = [];
      while (this.is("[")) {
        this.position += 1;
        if (this.is("]")) {
          this.position += 1;
          continue;
        }
        sizes.push(this.expression());
        this.expect("]");
      }
      if (this.is("{")) return this.arrayInitializer(`${name}[]`);
      if (!this.live) return null;
      if (sizes.length !== 1) throw new UnsupportedJava("multi-dimensional");
      const size = toIndex(sizes[0]);
      if (size < 0) throw new JavaException("NegativeArraySizeException", String(size));
      return new JArray(Array.from({ length: size }, () => defaultValue(name)));
    }

    const args = this.arguments();

    if (!this.live) return null;
    if (["ArrayList", "LinkedList", "Vector"].includes(name)) {
      const source = args[0];
      return new JList(source === undefined || typeof source === "number" ? [] : [...iterableItems(source)]);
    }
    if (["HashMap", "LinkedHashMap", "TreeMap"].includes(name)) {
      if (args.length && args[0] instanceof JMap) throw new UnsupportedJava("map copy");
      return new JMap();
    }
    if (["HashSet", "LinkedHashSet", "TreeSet"].includes(name)) {
      const set = new JSet([]);
      if (args[0] !== undefined && typeof args[0] !== "number") for (const item of iterableItems(args[0])) addToSet(set, item);
      return set;
    }
    if (isInstanceOf(name, "Exception") && name in JAVA_PACKAGES) {
      return new JavaException(name, typeof args[0] === "string" ? args[0] : undefined);
    }

    throw new UnsupportedJava(`new ${name}`);
  }

  // --- methods on values -------------------------------------------------------------------------------------

  private callMethod(target: Value, method: string, args: Value[], variable: string | null): Value {
    if (target === null) {
      const type = variable ? this.lookupSafe(variable)?.type ?? "Object" : "Object";
      const qualified = ["String", "Integer", "Long", "Double", "Boolean", "Object"].includes(type) ? `java.lang.${type}` : type.replace(/<.*>/, "").replace(/^(List|Map|Set|ArrayList|HashMap|HashSet)$/, "java.util.$1");
      const shortName = type === "String" ? "String" : qualified;
      throw new JavaException("NullPointerException", `Cannot invoke "${shortName}.${method}()" because "${variable ?? "<local1>"}" is null`);
    }
    if (target instanceof JavaException) return exceptionMethod(target, method);
    if (typeof target === "string") return stringMethod(target, method, args);
    if (target instanceof JList) return listMethod(target, method, args);
    if (target instanceof JMap) return mapMethod(target, method, args);
    if (target instanceof JSet) return setMethod(target, method, args);
    if (target instanceof JArray && method === "clone") return new JArray([...target.items]);
    if ((typeof target === "number" || target instanceof JDouble || typeof target === "boolean" || target instanceof JChar) && method === "equals") {
      return valuesEqual(target, args[0]);
    }
    if (typeof target === "number" && method === "intValue") return target;

    throw new UnsupportedJava(`method ${method}`);
  }
}

const NOT_STATIC = Symbol("not-static");

// ---------------------------------------------------------------------------------------------------------------
// Helpers on values

function defaultValue(type: string): Value {
  if (type.endsWith("[]")) return null;
  if (type === "boolean") return false;
  if (type === "double" || type === "float") return new JDouble(0);
  if (type === "char") return new JChar("\0");
  if (PRIMITIVES.has(type)) return 0;
  return null;
}

function parseNumber(text: string): Value {
  const clean = text.replace(/_/g, "");

  if (/^0[xX]/.test(clean)) return parseInt(clean.replace(/[lL]$/, ""), 16);
  if (/[fFdD]$/.test(clean) || /[.eE]/.test(clean)) return new JDouble(parseFloat(clean));
  return parseInt(clean.replace(/[lL]$/, ""), 10);
}

function asNumber(value: Value): number {
  if (typeof value === "number") return value;
  if (value instanceof JDouble) return value.v;
  if (value instanceof JChar) return value.c.charCodeAt(0);
  if (value === null) throw new JavaException("NullPointerException");
  throw new UnsupportedJava("number expected");
}

function toIndex(value: Value): number {
  return Math.trunc(asNumber(value));
}

function checkIndex(length: number, index: number, kind: "array" | "list"): number {
  if (index < 0 || index >= length) {
    throw new JavaException(kind === "array" ? "ArrayIndexOutOfBoundsException" : "IndexOutOfBoundsException", `Index ${index} out of bounds for length ${length}`);
  }
  return index;
}

function cast(type: string, value: Value): Value {
  const number = asNumber(value);

  if (type === "int" || type === "long" || type === "short" || type === "byte") return Math.trunc(number);
  if (type === "double" || type === "float") return new JDouble(number);
  if (type === "char") return new JChar(String.fromCharCode(number));
  throw new UnsupportedJava("cast");
}

function doubleToString(value: number): string {
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "Infinity" : "-Infinity";
  if (Number.isInteger(value) && Math.abs(value) < 1e7) return value.toFixed(1);
  return String(value);
}

function javaString(value: Value): string {
  if (value === null) return "null";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof JDouble) return doubleToString(value.v);
  if (value instanceof JChar) return value.c;
  if (value instanceof JList || value instanceof JSet) return `[${value.items.map(javaString).join(", ")}]`;
  if (value instanceof JMap) return `{${value.entries.map(([key, item]) => `${javaString(key)}=${javaString(item)}`).join(", ")}}`;
  if (value instanceof JArray) throw new UnsupportedJava("array identity");
  if (value instanceof JavaException) return describeException(value);
  throw new UnsupportedJava("toString");
}

function exceptionMethod(error: JavaException, method: string): Value {
  if (method === "getMessage") return error.detail ?? null;
  if (method === "toString") return describeException(error);
  throw new UnsupportedJava(`exception.${method}`);
}

function describeException(error: JavaException): string {
  const name = `${JAVA_PACKAGES[error.type] ?? "java.lang"}.${error.type}`;
  return error.detail !== undefined ? `${name}: ${error.detail}` : name;
}

function valuesEqual(a: Value, b: Value): boolean {
  if (a === null || b === null) return a === b;
  if (a instanceof JDouble || b instanceof JDouble) return a instanceof JDouble && b instanceof JDouble && a.v === b.v;
  if (a instanceof JChar || b instanceof JChar) return a instanceof JChar && b instanceof JChar && a.c === b.c;
  if (a instanceof JList && b instanceof JList) return a.items.length === b.items.length && a.items.every((item, i) => valuesEqual(item, b.items[i]));
  if (a instanceof JArray || b instanceof JArray) return a === b;
  return a === b;
}

function binary(operator: string, left: Value, right: Value): Value {
  if (operator === "&&") return left === true && right === true;
  if (operator === "||") return left === true || right === true;

  if (operator === "+" && (typeof left === "string" || typeof right === "string")) return javaString(left) + javaString(right);

  if (operator === "==" || operator === "!=") {
    let equal: boolean;
    if (left === null || right === null) equal = left === right;
    else if (typeof left === "string" || typeof right === "string") {
      // Literals are interned; objects built with `new String` are rejected before they get here.
      equal = left === right;
    } else if (left instanceof JChar && right instanceof JChar) equal = left.c === right.c;
    else if (typeof left === "boolean" || typeof right === "boolean") equal = left === right;
    else if (left instanceof JArray || left instanceof JList || left instanceof JSet || left instanceof JMap) equal = left === right;
    else equal = asNumber(left) === asNumber(right);
    return operator === "==" ? equal : !equal;
  }

  const wide = left instanceof JDouble || right instanceof JDouble;
  const a = asNumber(left);
  const b = asNumber(right);

  switch (operator) {
    case "<": return a < b;
    case ">": return a > b;
    case "<=": return a <= b;
    case ">=": return a >= b;
    case "+": return wide ? new JDouble(a + b) : wrapInt(a + b);
    case "-": return wide ? new JDouble(a - b) : wrapInt(a - b);
    case "*": return wide ? new JDouble(a * b) : wrapInt(a * b);
    case "/":
      if (wide) return new JDouble(a / b);
      if (b === 0) throw new JavaException("ArithmeticException", "/ by zero");
      return Math.trunc(a / b);
    case "%":
      if (wide) return new JDouble(a % b);
      if (b === 0) throw new JavaException("ArithmeticException", "/ by zero");
      return a % b;
    default:
      throw new UnsupportedJava(`operator ${operator}`);
  }
}

// int arithmetic wraps like Java's 32-bit int (long is rare in the snippets and treated the same way up to 2^53).
function wrapInt(value: number): number {
  return Number.isSafeInteger(value) && Math.abs(value) > 2147483647 ? Number(BigInt.asIntN(32, BigInt(value))) : value;
}

function iterableItems(value: Value): Value[] {
  if (value instanceof JArray || value instanceof JList || value instanceof JSet) return [...value.items];
  if (value === null) throw new JavaException("NullPointerException");
  throw new UnsupportedJava("iterable");
}

function addToSet(set: JSet, item: Value): boolean {
  if (set.items.some((existing) => valuesEqual(existing, item))) return false;
  set.items.push(item);
  return true;
}

function formatJava(args: Value[]): string {
  const [pattern, ...values] = args;
  if (typeof pattern !== "string") throw new UnsupportedJava("format");
  let next = 0;

  return pattern.replace(/%([-+0 ,]*)(\d+)?(?:\.(\d+))?([dsfnbxcS%])/g, (_, flags: string, width: string | undefined, precision: string | undefined, conversion: string) => {
    if (conversion === "n") return "\n";
    if (conversion === "%") return "%";
    const value = values[next++];
    let text: string;

    if (conversion === "d") text = String(Math.trunc(asNumber(value)));
    else if (conversion === "f") text = asNumber(value).toFixed(precision === undefined ? 6 : Number(precision));
    else if (conversion === "x") text = Math.trunc(asNumber(value)).toString(16);
    else if (conversion === "c") text = javaString(value);
    else text = javaString(value);

    if (flags.includes(",")) text = text.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    if (width) text = flags.includes("-") ? text.padEnd(Number(width)) : text.padStart(Number(width), flags.includes("0") ? "0" : " ");
    return conversion === "S" ? text.toUpperCase() : text;
  });
}

function stringMethod(text: string, method: string, args: Value[]): Value {
  const argument = (index: number): string => javaString(args[index] ?? null);

  switch (method) {
    case "length": return text.length;
    case "isEmpty": return text.length === 0;
    case "isBlank": return text.trim().length === 0;
    case "toUpperCase": return text.toUpperCase();
    case "toLowerCase": return text.toLowerCase();
    case "trim":
    case "strip": return text.trim();
    case "equals": return typeof args[0] === "string" && args[0] === text;
    case "equalsIgnoreCase": return typeof args[0] === "string" && args[0].toLowerCase() === text.toLowerCase();
    case "contains": return text.includes(argument(0));
    case "startsWith": return text.startsWith(argument(0));
    case "endsWith": return text.endsWith(argument(0));
    case "indexOf": return text.indexOf(argument(0));
    case "concat": return text + argument(0);
    case "repeat": return text.repeat(Math.max(0, toIndex(args[0])));
    case "replace": return text.split(argument(0)).join(argument(1));
    case "toString": return text;
    case "charAt": {
      const index = toIndex(args[0]);
      if (index < 0 || index >= text.length) {
        throw new JavaException("StringIndexOutOfBoundsException", `Index ${index} out of bounds for length ${text.length}`);
      }
      return new JChar(text[index]);
    }
    case "substring": {
      const start = toIndex(args[0]);
      const end = args[1] === undefined ? text.length : toIndex(args[1]);
      if (start < 0 || end > text.length || start > end) {
        throw new JavaException("StringIndexOutOfBoundsException", `begin ${start}, end ${end}, length ${text.length}`);
      }
      return text.slice(start, end);
    }
    default:
      throw new UnsupportedJava(`String.${method}`);
  }
}

function listMethod(list: JList, method: string, args: Value[]): Value {
  const mutate = (): void => {
    if (list.immutable) throw new JavaException("UnsupportedOperationException");
  };

  switch (method) {
    case "size": return list.items.length;
    case "isEmpty": return list.items.length === 0;
    case "get": return list.items[checkIndex(list.items.length, toIndex(args[0]), "list")];
    case "add":
      mutate();
      if (args.length === 2) {
        const at = toIndex(args[0]);
        if (at < 0 || at > list.items.length) throw new JavaException("IndexOutOfBoundsException", `Index: ${at}, Size: ${list.items.length}`);
        list.items.splice(at, 0, args[1]);
      } else {
        list.items.push(args[0]);
      }
      return true;
    case "set": {
      mutate();
      const index = checkIndex(list.items.length, toIndex(args[0]), "list");
      const old = list.items[index];
      list.items[index] = args[1];
      return old;
    }
    case "remove": {
      mutate();
      if (typeof args[0] === "number") return list.items.splice(checkIndex(list.items.length, args[0], "list"), 1)[0];
      const at = list.items.findIndex((item) => valuesEqual(item, args[0]));
      if (at >= 0) list.items.splice(at, 1);
      return at >= 0;
    }
    case "contains": return list.items.some((item) => valuesEqual(item, args[0]));
    case "indexOf": return list.items.findIndex((item) => valuesEqual(item, args[0]));
    case "clear":
      mutate();
      list.items.length = 0;
      return null;
    case "toString": return javaString(list);
    default:
      throw new UnsupportedJava(`List.${method}`);
  }
}

function findEntry(map: JMap, key: Value): [Value, Value] | undefined {
  return map.entries.find(([existing]) => valuesEqual(existing, key));
}

function mapMethod(map: JMap, method: string, args: Value[]): Value {
  switch (method) {
    case "put": {
      const entry = findEntry(map, args[0]);
      const old = entry ? entry[1] : null;
      if (entry) entry[1] = args[1];
      else map.entries.push([args[0], args[1]]);
      return old;
    }
    case "get": return findEntry(map, args[0])?.[1] ?? null;
    case "getOrDefault": {
      const entry = findEntry(map, args[0]);
      return entry ? entry[1] : args[1];
    }
    case "putIfAbsent": {
      const entry = findEntry(map, args[0]);
      if (entry && entry[1] !== null) return entry[1];
      if (entry) entry[1] = args[1];
      else map.entries.push([args[0], args[1]]);
      return null;
    }
    case "containsKey": return findEntry(map, args[0]) !== undefined;
    case "size": return map.entries.length;
    case "isEmpty": return map.entries.length === 0;
    case "remove": {
      const at = map.entries.findIndex(([key]) => valuesEqual(key, args[0]));
      return at >= 0 ? map.entries.splice(at, 1)[0][1] : null;
    }
    case "toString": return javaString(map);
    default:
      throw new UnsupportedJava(`Map.${method}`);
  }
}

function setMethod(set: JSet, method: string, args: Value[]): Value {
  switch (method) {
    case "add": return addToSet(set, args[0]);
    case "contains": return set.items.some((item) => valuesEqual(item, args[0]));
    case "size": return set.items.length;
    case "isEmpty": return set.items.length === 0;
    case "remove": {
      const at = set.items.findIndex((item) => valuesEqual(item, args[0]));
      if (at >= 0) set.items.splice(at, 1);
      return at >= 0;
    }
    case "toString": return javaString(set);
    default:
      throw new UnsupportedJava(`Set.${method}`);
  }
}

function staticCall(owner: string, member: string, args: Value[]): Value {
  const key = `${owner}.${member}`;

  switch (key) {
    case "List.of": return new JList([...args], true);
    case "Arrays.asList": return new JList([...args]);
    case "Set.of": return new JSet([...args]);
    case "Arrays.toString": {
      if (args[0] === null) return "null";
      return `[${iterableItems(args[0]).map(javaString).join(", ")}]`;
    }
    case "String.valueOf": return javaString(args[0]);
    case "String.format": return formatJava(args);
    case "Integer.valueOf":
    case "Integer.parseInt": {
      if (typeof args[0] === "number") return args[0];
      const text = javaString(args[0]);
      if (args[0] === null || !/^[+-]?\d+$/.test(text)) {
        throw new JavaException("NumberFormatException", args[0] === null ? "Cannot parse null string: null" : `For input string: "${text}"`);
      }
      return parseInt(text, 10);
    }
    case "Double.parseDouble": {
      const text = javaString(args[0]);
      if (Number.isNaN(Number(text)) || text.trim() === "") throw new JavaException("NumberFormatException", `For input string: "${text}"`);
      return new JDouble(Number(text));
    }
    case "Objects.equals": return valuesEqual(args[0], args[1]);
    case "Objects.isNull": return args[0] === null;
    case "Objects.nonNull": return args[0] !== null;
    case "Math.max":
    case "Math.min": {
      const wide = args.some((arg) => arg instanceof JDouble);
      const result = (member === "max" ? Math.max : Math.min)(asNumber(args[0]), asNumber(args[1]));
      return wide ? new JDouble(result) : result;
    }
    case "Math.abs": return args[0] instanceof JDouble ? new JDouble(Math.abs(args[0].v)) : Math.abs(asNumber(args[0]));
    case "Math.pow": return new JDouble(Math.pow(asNumber(args[0]), asNumber(args[1])));
    case "Math.sqrt": return new JDouble(Math.sqrt(asNumber(args[0])));
    default:
      throw new UnsupportedJava(key);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Curated consoles: what the card snippets print when they run with the values the card tells.

type CuratedLine = string | { stderr: string };

const CURATED: Record<string, readonly CuratedLine[]> = {
  "syntax-primitives-vs-wrappers": [
    "[estado ao final da execução]",
    "idade = 30",
    "idadeOpcional = null",
    "notas = [10]",
    "primeira = 10",
  ],
  "syntax-var-inference": [
    "nome: java.lang.String = DevLife",
    "total: int = 42",
    "pedidos: java.util.ArrayList = []",
  ],
  "syntax-array-init": ["3"],
  "syntax-final-immutability": [
    "[estado ao final da execução]",
    "limite = 100",
    "nomes = [Ana]",
    "// limite = 200 e nomes = new ArrayList<>() não compilam: a referência é final",
  ],
  "control-for-vs-foreach": ["0 - Ana", "1 - Bia", "2 - Caio", "Ana", "Bia", "Caio"],
  "control-switch-expression": ["tipo = Fim de semana"],
  "control-while-vs-do-while": [
    "[estado ao final da execução]",
    "tentativas = 3",
    "opcao = 0 (o do-while leu a opção antes de testar a condição)",
  ],
  "exceptions-try-catch-finally": ["Divisão inválida: / by zero", "Sempre executa"],
  "exceptions-try-with-resources": [
    "id,nome,email",
    "[AutoCloseable] leitor.close() chamado automaticamente ao sair do try",
  ],
  "exceptions-checked-vs-unchecked": [
    {
      stderr:
        'Exception in thread "main" java.lang.IllegalArgumentException: valor inválido\n\tat Main.main(Main.java:12)',
    },
  ],
  "collections-list-vs-arraylist": ["Ana", "Bia"],
  "collections-map-getordefault": [
    "[estado ao final da execução]",
    "qtdMouse = 0",
    "contagem = {java=2, spring=1}",
  ],
  "collections-map-putifabsent": [
    "[estado ao final da execução]",
    "config = {ambiente=dev, regiao=sa-east-1}",
    "porTime = {backend=[Ana]}",
  ],
  "collections-set-no-duplicates": ["1", "novo = false", "unicos = [3, 1, 2]"],
  "collections-comparator-sort": [
    "[Pessoa[nome=Bia, idade=30], Pessoa[nome=Caio, idade=30], Pessoa[nome=Ana, idade=25]]",
  ],
  "oop-equals-vs-double-equals": ["false", "true", "true"],
  "oop-static-vs-instance": ["r = 5", "acumulado da nova instância = 5"],
  "oop-record-dto": ["Ana"],
};

// ---------------------------------------------------------------------------------------------------------------
// Public API

function hashOf(text: string): number {
  let hash = 5381;

  for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;

  return hash;
}

// A believable, stable "run time": the same code always shows the same number.
function simulatedTime(seed: string): number {
  return 6 + (hashOf(seed) % 37);
}

function stackTraceFor(error: JavaException): string {
  return `Exception in thread "main" ${describeException(error)}\n\tat Main.main(Main.java)`;
}

function buildResult(logs: Logs, seed: string): JavaRunResult {
  const hasError = logs.some((entry) => entry.type === "stderr");

  return {
    output: logs.map((entry) => entry.text).join("\n"),
    executionTimeMs: simulatedTime(seed),
    hasError,
    logs,
  };
}

function curatedLogs(lines: readonly CuratedLine[]): Logs {
  return lines.map((line) => (typeof line === "string" ? { type: "stdout" as const, text: line } : { type: "stderr" as const, text: line.stderr }));
}

// Last resort for code that is neither interpretable nor curated: echo the text literals it prints.
function literalFallback(source: string): Logs {
  const printed = [...source.matchAll(/System\.out\.println\(\s*"((?:[^"\\]|\\.)*)"\s*\)/g)].map((match) => match[1].replace(/\\"/g, '"').replace(/\\n/g, " "));

  return printed.length
    ? printed.map((text) => ({ type: "stdout" as const, text }))
    : [{ type: "stdout" as const, text: SILENT_RUN }];
}

interface Interpretation {
  logs: Logs;
  // The code ran to the end or died with a Java exception; false when it needs real Java.
  supported: boolean;
  failure: JavaException | null;
}

function interpret(source: string): Interpretation {
  const logs: Logs = [];

  try {
    const interpreter = new Interpreter(tokenize(source), logs);

    try {
      interpreter.run();
      return { logs, supported: true, failure: null };
    } catch (error) {
      if (error instanceof JavaException) {
        interpreter.flush();
        return { logs, supported: true, failure: error };
      }
      if (error instanceof ControlFlow) return { logs, supported: true, failure: null };
      throw error;
    }
  } catch {
    return { logs: [], supported: false, failure: null };
  }
}

const SILENT_RUN = "(o trecho executou sem imprimir nada no console)";

export function runJava(source: string, options: JavaRunOptions = {}): JavaRunResult {
  const seed = options.id ?? source;
  const curated = options.id ? CURATED[options.id] : undefined;
  const { logs, supported, failure } = interpret(source);

  if (supported && failure) {
    return buildResult([...logs, { type: "stderr", text: stackTraceFor(failure) }], seed);
  }

  // Code that printed something is shown as it ran; silent code borrows the card's console, if it has one.
  if (supported && (logs.length > 0 || !curated)) {
    return buildResult(logs.length ? logs : [{ type: "stdout", text: SILENT_RUN }], seed);
  }

  if (curated) return buildResult(curatedLogs(curated), seed);

  return buildResult(literalFallback(source), seed);
}

// The card catalog calls it with the card; keeps the id-to-console rule in one place.
export function hasCuratedConsole(id: string): boolean {
  return Object.hasOwn(CURATED, id);
}
