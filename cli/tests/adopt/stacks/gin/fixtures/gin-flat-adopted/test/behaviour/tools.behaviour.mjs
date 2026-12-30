import assert from "node:assert/strict";
import { test } from "node:test";
import { admin, ask, member } from "./client.mjs";

test("a stranger sees no tools", async () => {
  for (const [method, path] of [["GET", "/api/tools"], ["GET", "/api/tools/1"], ["POST", "/api/tools"]]) {
    assert.deepEqual(await ask(method, path).then(({ status, json }) => [status, json]), [401, { error: "sign in first" }]);
  }
});

test("the admin adds tools, and members see them, newest first", async () => {
  const [keeper, nora] = [await admin(), await member()];
  const titles = [];
  for (let index = 0; index < 7; index += 1) {
    const { status, json } = await ask("POST", "/api/tools", { token: keeper.token, body: { title: `Saw ${index}`, dailyFee: 50 } });
    assert.equal(status, 201);
    assert.deepEqual([json.title, json.dailyFee, json.lent], [`Saw ${index}`, 50, false]);
    titles.unshift(json.title);
  }
  const { status, json, headers } = await ask("GET", "/api/tools?limit=7", { token: nora.token });
  assert.equal(status, 200);
  assert.deepEqual(json.tools.map((tool) => tool.title), titles);
  assert.equal(headers.get("x-total-count"), "7");
  const one = await ask("GET", `/api/tools/${json.tools[0].id}`, { token: nora.token });
  assert.deepEqual([one.status, one.json], [200, json.tools[0]]);
});

test("refuses what it should", async () => {
  const [keeper, nora] = [await admin(), await member()];
  const answer = async (...request) => { const { status, json } = await ask(...request); return [status, json.error]; };
  assert.deepEqual(await answer("POST", "/api/tools", { token: nora.token, body: { title: "Axe" } }), [403, "only for an admin"]);
  assert.deepEqual(await answer("POST", "/api/tools", { token: keeper.token, body: { dailyFee: 1 } }), [400, "title is required, and dailyFee must be between 0 and 5000"]);
  assert.deepEqual(await answer("POST", "/api/tools", { token: keeper.token, body: { title: "Axe", dailyFee: 5001 } }), [400, "title is required, and dailyFee must be between 0 and 5000"]);
  assert.deepEqual(await answer("GET", "/api/tools?limit=0", { token: nora.token }), [400, "limit must be between 1 and 100"]);
  assert.deepEqual(await answer("GET", "/api/tools/none", { token: nora.token }), [404, "no such tool"]);
});
