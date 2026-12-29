const base = process.env.BASE_URL;

/** One request: its status, headers and parsed body (or text). */
export async function send(method, route, { body, token } = {}) {
  const response = await fetch(base + route, {
    method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const json = response.headers.get("content-type")?.includes("json");
  return { status: response.status, headers: response.headers, body: json ? JSON.parse(text) : text };
}

/** A new user and a token for them. */
export async function signIn(email) {
  const { body: user } = await send("POST", "/api/users", { body: { email } });
  const { body } = await send("POST", "/api/login", { body: { email } });
  return { user, token: body.token };
}
