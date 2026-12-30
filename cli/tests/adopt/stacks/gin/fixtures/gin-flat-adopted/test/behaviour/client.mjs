const url = process.env.BASE_URL;

/** Sends a request and reads the answer. */
export async function ask(method, path, { token, body } = {}) {
  const response = await fetch(url + path, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const json = /json/.test(response.headers.get("content-type") ?? "") ? JSON.parse(text) : undefined;
  return { status: response.status, headers: response.headers, text, json };
}

let count = 0;
/** A member of this name, or a new one, with a token. */
export async function member(name = `member-${process.pid}-${(count += 1)}`) {
  await ask("POST", "/api/members", { body: { name, pin: "123456" } });
  const { json } = await ask("POST", "/api/login", { body: { name, pin: "123456" } });
  return { ...json.member, token: json.token };
}
/** The name the environment gives the admin. */
export const admin = () => member("the-keeper");
