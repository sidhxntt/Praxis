import assert from "node:assert/strict";
import { test } from "node:test";
import { admin, ask, member } from "./client.mjs";

const tool = async (token, title) => (await ask("POST", "/api/tools", { token, body: { title, dailyFee: 20 } })).json;

test("a member borrows a tool and gives it back; another does not see the loan", async () => {
  const [keeper, nora, ole] = [await admin(), await member(), await member()];
  const drill = await tool(keeper.token, "Drill");
  const loan = await ask("POST", `/api/tools/${drill.id}/loans`, { token: nora.token, body: { days: 3 } });
  assert.equal(loan.status, 201);
  assert.deepEqual([loan.json.toolId, loan.json.memberId, loan.json.returnedAt, loan.json.lateFee], [drill.id, nora.id, null, 0]);
  assert.equal(Math.round((Date.parse(loan.json.dueAt) - Date.now()) / 86_400_000), 3);
  assert.equal((await ask("GET", `/api/tools/${drill.id}`, { token: ole.token })).json.lent, true);
  const again = await ask("POST", `/api/tools/${drill.id}/loans`, { token: ole.token });
  assert.deepEqual([again.status, again.json], [409, { error: "this tool is lent" }]);

  assert.deepEqual((await ask("GET", "/api/loans", { token: ole.token })).json, { loans: [] });
  const hidden = await ask("POST", `/api/loans/${loan.json.id}/return`, { token: ole.token });
  assert.deepEqual([hidden.status, hidden.json], [404, { error: "no such loan" }]);
  const back = await ask("POST", `/api/loans/${loan.json.id}/return`, { token: nora.token });
  assert.deepEqual([back.status, back.json.id, back.json.lateFee], [200, loan.json.id, 0]);
  const twice = await ask("POST", `/api/loans/${loan.json.id}/return`, { token: keeper.token });
  assert.deepEqual([twice.status, twice.json], [409, { error: "this loan has ended" }]);
});

test("three at a time, and the admin sees every loan", async () => {
  const [keeper, nora] = [await admin(), await member()];
  const tools = [];
  for (let index = 0; index < 4; index += 1) tools.push(await tool(keeper.token, `Plane ${index}`));
  for (const item of tools.slice(0, 3)) assert.equal((await ask("POST", `/api/tools/${item.id}/loans`, { token: nora.token })).status, 201);
  const fourth = await ask("POST", `/api/tools/${tools[3].id}/loans`, { token: nora.token });
  assert.deepEqual([fourth.status, fourth.json], [403, { error: "give a tool back first" }]);
  const days = await ask("POST", `/api/tools/${tools[3].id}/loans`, { token: nora.token, body: { days: 31 } });
  assert.deepEqual([days.status, days.json], [400, { error: "days must be between 1 and 30" }]);
  const none = await ask("POST", "/api/tools/none/loans", { token: nora.token });
  assert.deepEqual([none.status, none.json], [404, { error: "no such tool" }]);

  const mine = (await ask("GET", "/api/loans", { token: nora.token })).json.loans;
  assert.deepEqual([mine.length, new Set(mine.map((loan) => loan.memberId))], [3, new Set([nora.id])]);
  const all = (await ask("GET", "/api/loans", { token: keeper.token })).json.loans;
  assert.ok(all.length >= 4);
  assert.ok(new Set(all.map((loan) => loan.memberId)).size >= 2);
});

test("a stranger sees no loans", async () => {
  for (const [method, path] of [["GET", "/api/loans"], ["POST", "/api/loans/1/return"], ["POST", "/api/tools/1/loans"]]) assert.equal((await ask(method, path)).status, 401);
});
