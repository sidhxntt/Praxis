import process from "node:process";

/** The project, as adopt records it, and the same Supabase to make people and data. */
export const { BASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;

const send = (method, url, key, token, body) =>
  fetch(url, { method, headers: { apikey: key, authorization: `Bearer ${token}`, "content-type": "application/json", prefer: "return=representation" }, body: body && JSON.stringify(body) });

/** Asks the project as nobody, as a person or as the service. */
export const ask = (method, path, token = anon, body = undefined) => send(method, `${BASE_URL}${path}`, token === service ? service : anon, token, body);

export async function person(name) {
  const user = { email: `${name}@example.com`, password: "only-for-tests-1", email_confirm: true, user_metadata: { name } };
  const made = await (await send("POST", `${SUPABASE_URL}/auth/v1/admin/users`, service, service, user)).json();
  const signedIn = await (await send("POST", `${SUPABASE_URL}/auth/v1/token?grant_type=password`, anon, anon, user)).json();
  return { id: made.id, token: signedIn.access_token };
}
