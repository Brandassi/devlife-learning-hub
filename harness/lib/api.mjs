import { API_URL } from "./stack.mjs";

// A bare HTTP client for the bridge, used to create users and to look at the server's side of things.
// A "raw device" is a session + device id that speaks the API directly, with no browser engine in between.

export async function call(method, path, { token, deviceId, body, headers = {} } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(deviceId ? { "X-DevLife-Device": deviceId, "X-DevLife-Device-Name": encodeURIComponent(`Raw ${deviceId}`) } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  }).catch((error) => {
    // "fetch failed" alone says nothing: name the request and the real cause.
    throw new Error(`${method} ${path} failed: ${error.message} (${error.cause?.code ?? error.cause?.message ?? error.name})`);
  });
  const text = await response.text();
  let json = null;

  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON.
  }

  return { status: response.status, body: json, text };
}

let counter = 0;

const person = (username, extra = {}) => ({
  firstName: "Harness",
  lastName: username,
  username,
  email: `${username}@example.com`,
  phone: "(11) 91234-5678",
  password: "Harness-pass-1!",
  ...extra,
});

export async function bootstrapAdmin() {
  const admin = person("admin_h");
  const response = await call("POST", "/api/auth/bootstrap", { body: admin, deviceId: "harness-admin" });

  if (response.status !== 201) {
    throw new Error(`bootstrap failed: ${response.status} ${response.text}`);
  }

  // The bootstrap flow fixes the administrator's username itself (Sprint 21); the e-mail always signs in.
  return { ...admin, username: admin.email, id: response.body.user.id, token: response.body.token };
}

export async function registerStudent(prefix = "student") {
  counter += 1;

  const student = person(`${prefix}_${Date.now().toString(36)}${counter}`);
  const response = await call("POST", "/api/auth/register", { body: student, deviceId: `harness-${student.username}` });

  if (response.status !== 201) {
    throw new Error(`register failed: ${response.status} ${response.text}`);
  }

  return { ...student, id: response.body.user.id, token: response.body.token };
}

export async function login(user, deviceId) {
  const response = await call("POST", "/api/auth/login", { body: { identifier: user.username, password: user.password, remember: false }, deviceId });

  if (response.status !== 200) {
    throw new Error(`login failed: ${response.status} ${response.text}`);
  }

  return { token: response.body.token, sessionId: response.body.sessionId };
}
