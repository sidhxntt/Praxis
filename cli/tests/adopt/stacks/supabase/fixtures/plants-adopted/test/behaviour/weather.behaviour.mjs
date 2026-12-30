import assert from "node:assert/strict";
import process from "node:process";
import { test } from "node:test";
import { BASE_URL, ask, service } from "./people.mjs";

const report = (key, body) => fetch(`${BASE_URL}/functions/v1/weather-hook`, { method: "POST", headers: { "x-weather-key": key }, body: JSON.stringify(body) });

test("the weather service stores rain", async () => {
  const key = process.env.WEATHER_HOOK_KEY;
  assert.deepEqual(await (await report("wrong", {})).json(), { error: "wrong_key" });
  assert.equal((await report(key, { town: "Pune" })).status, 400);
  assert.deepEqual(await (await report(key, { town: "Pune", rain: 0.1 })).json(), { stored: false });
  const stored = await report(key, { town: "Pune", rain: 0.2 });
  assert.equal(stored.status, 201);
  assert.equal((await stored.json()).stored, true);
  assert.equal((await fetch(`${BASE_URL}/functions/v1/weather-hook`)).status, 405);
  assert.deepEqual(await (await ask("GET", "/rest/v1/weather_reports?select=town")).json(), []);
  assert.equal((await (await ask("GET", "/rest/v1/weather_reports?select=*", service)).json()).length, 1);
});
