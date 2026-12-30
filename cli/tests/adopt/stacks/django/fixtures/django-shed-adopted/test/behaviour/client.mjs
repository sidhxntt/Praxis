/** Requests to the API with JSON, as somebody or as nobody. */
export const url = process.env.BASE_URL;

export async function call(method, path, { token, body } = {}) {
  const response = await fetch(`${url}${path}`, {
    method,
    redirect: "manual",
    headers: { ...(token ? { authorization: `Token ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: /json/.test(response.headers.get("content-type") ?? "") && text ? JSON.parse(text) : text };
}

const PASSWORD = "a long enough one";
let people = 0;

/** A new member who is signed in. */
export async function member(nickname = "") {
  const email = `member${process.pid}-${(people += 1)}@example.com`;
  const { body: account } = await call("POST", "/api/signup/", { body: { email, password: PASSWORD, nickname } });
  const { body } = await call("POST", "/api/login/", { body: { email, password: PASSWORD } });
  return { ...account, token: body.token, password: PASSWORD };
}

/** The account that was made after the migrations. */
export async function staff() {
  const { DJANGO_SUPERUSER_EMAIL: email, DJANGO_SUPERUSER_PASSWORD: password } = process.env;
  return (await call("POST", "/api/login/", { body: { email, password } })).body.token;
}

export async function tool(token, name, more = {}) {
  return (await call("POST", "/api/tools/", { token, body: { name, kind: "hand", day_cents: 200, ...more } })).body;
}
