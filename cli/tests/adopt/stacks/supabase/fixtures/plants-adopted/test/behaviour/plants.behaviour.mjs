import assert from "node:assert/strict";
import { test } from "node:test";
import { ask, person, service } from "./people.mjs";

test("people have their own plants", async () => {
  const [ada, bob] = [await person("ada"), await person("bob")];
  assert.equal((await ask("GET", "/rest/v1/profiles?select=display_name")).status, 200);
  for (const name of ["Fern", "Ivy", "Palm", "Moss", "Rose", "Lily"]) {
    assert.equal((await ask("POST", "/rest/v1/plants", ada.token, { name, water_every_days: 3 })).status, 201);
  }
  assert.equal((await ask("POST", "/rest/v1/plants", ada.token, { name: "" })).status, 400);
  const plants = await (await ask("GET", "/rest/v1/plants?select=*&order=created_at", ada.token)).json();
  assert.equal(plants.length, 6);
  assert.deepEqual(await (await ask("GET", "/rest/v1/plants?select=*", bob.token)).json(), []);
  assert.equal((await (await ask("GET", "/rest/v1/plants?select=*", service)).json()).length, 6);

  const water = (token) => ask("POST", "/rest/v1/rpc/water_plant", token, { plant: plants[0].id });
  assert.equal((await water()).status, 401);
  assert.notEqual((await water(bob.token)).status, 200);
  assert.equal((await water(ada.token)).status, 200);
  // Anyone may write tips today. That is how it is.
  assert.equal((await ask("POST", "/rest/v1/care_tips", undefined, { tip: "Sing." })).status, 201);
  assert.equal((await (await ask("GET", "/rest/v1/care_tips")).json()).length, 3);

  const card = await ask("GET", `/functions/v1/share-card/${plants[0].id}`);
  assert.equal(card.status, 200);
  assert.match(await card.text(), /<h1>Fern<\/h1><p>Every 3 days<\/p><a href="https:\/\/plants\.example\.com\/plants\//);
  assert.equal((await ask("GET", "/functions/v1/share-card/00000000-0000-4000-8000-000000000000")).status, 404);

  const report = await ask("POST", "/functions/v1/plant-report", ada.token);
  assert.equal(report.status, 200);
  const body = await report.json();
  assert.deepEqual([body.plants.length, body.overdue, body.plants[1].dueInDays], [6, 5, -1]);
  assert.equal((await ask("GET", "/functions/v1/plant-report", ada.token)).status, 405);
  assert.equal((await ask("POST", "/functions/v1/plant-report")).status, 401);
});
