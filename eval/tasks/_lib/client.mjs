// The HTTP client the hidden tests use. The tests never read the repository:
// they talk to the running application over HTTP, so every arm is graded the
// same way. EVAL_BASE_URL is set by the grader.

const base = (process.env.EVAL_BASE_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");

let counter = 0;

/**
 * One request against the application under test.
 * @returns {Promise<{ status: number, body: any, headers: Headers, text: string }>}
 */
export async function api(path, { method = "GET", body, token, headers = {}, redirect = "manual" } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    redirect,
    headers: {
      accept: "application/json",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = text === "" ? undefined : JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  return { status: response.status, body: parsed, headers: response.headers, text };
}

/** An address no other test in the run has used. */
export const uniqueEmail = (prefix = "probe") => `${prefix}-${process.pid}-${++counter}-${Math.random().toString(36).slice(2, 8)}@example.test`;

export const PASSWORD = "evaluation-password-1";

/** Registers a user and returns its token and public user. */
export async function signUp(prefix) {
  const created = await api("/api/v1/auth/register", { method: "POST", body: { email: uniqueEmail(prefix), password: PASSWORD } });
  if (created.status !== 201) throw new Error(`register answered ${created.status}: ${created.text.slice(0, 200)}`);
  return { token: created.body.token, user: created.body.user, status: created.status };
}

/** Waits until `probe` returns a truthy value, or fails after `timeoutMs`. */
export async function until(probe, { timeoutMs = 10_000, intervalMs = 250, what = "the condition" } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value) return value;
    if (Date.now() >= deadline) throw new Error(`${what} did not happen within ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/** The JSON error body every arm returns: { error: { code, message, … } }. */
export const hasErrorEnvelope = (body) => Boolean(body) && typeof body === "object" && typeof body.error === "object" && body.error !== null;
