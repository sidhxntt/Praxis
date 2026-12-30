import assert from "node:assert/strict";
import { test } from "node:test";
import { call, member, staff, tool } from "./client.mjs";

const borrow = (who, item, days = 3) => call("POST", "/api/loans/", { token: who.token, body: { tool: item.id, starts_on: "2026-05-01", days } });

test("a loan has a price, and costs more when it is late", async () => {
  const [ada, token] = [await member(), await staff()];
  const loan = await borrow(ada, await tool(token, "Ladder", { day_cents: 300 }), 7);
  assert.equal(loan.status, 201);
  assert.deepEqual({ ...loan.body, id: 0 }, { id: 0, tool: "Ladder", starts_on: "2026-05-01", due_on: "2026-05-08", returned_on: null, price_cents: 1890, late_cents: 0 });
  const back = await call("POST", `/api/loans/${loan.body.id}/return/`, { token: ada.token, body: { today: "2026-05-10" } });
  assert.deepEqual([back.status, back.body.returned_on, back.body.late_cents], [200, "2026-05-10", 300]);
  const again = await call("POST", `/api/loans/${loan.body.id}/return/`, { token: ada.token, body: { today: "2026-05-10" } });
  assert.deepEqual([again.status, again.body], [400, { detail: "This tool is back already." }]);
});

test("the rules of borrowing", async () => {
  const [ada, bob, token] = [await member(), await member(), await staff()];
  const saw = await tool(token, "Circular saw");
  assert.deepEqual((await borrow(ada, saw, 29)).body, { days: ["A loan takes 28 days at most."] });
  assert.deepEqual((await borrow(ada, saw, 0)).body, { days: ["Ensure this value is greater than or equal to 1."] });
  assert.deepEqual((await borrow(ada, { id: 0 })).body, { tool: ["There is no such tool."] });
  assert.equal((await borrow(ada, saw)).status, 201);
  assert.deepEqual((await borrow(bob, saw)).body, { tool: ["Someone has it at home."] });
  for (const name of ["Wrench", "Pliers"]) assert.equal((await borrow(ada, await tool(token, name))).status, 201);
  assert.deepEqual((await borrow(ada, await tool(token, "Level"))).body, { detail: "Bring a tool back first." });
});

test("everyone sees their own loans, the last one first", async () => {
  const [ada, bob, token] = [await member(), await member(), await staff()];
  const ids = [];
  for (let index = 0; index < 7; index += 1) {
    const { body } = await borrow(ada, await tool(token, `Clamp ${index}`), 1);
    ids.unshift(body.id);
    await call("POST", `/api/loans/${body.id}/return/`, { token: ada.token, body: { today: "2026-05-02" } });
  }
  const mine = (await call("GET", "/api/loans/?size=10", { token: ada.token })).body;
  assert.deepEqual([mine.count, mine.results.map((loan) => loan.id)], [7, ids]);
  assert.equal((await call("GET", `/api/loans/${ids[0]}/`, { token: ada.token })).body.tool, "Clamp 6");
  assert.deepEqual((await call("GET", "/api/loans/summary/", { token: ada.token })).body, { loans: 7, at_home: 0, cents: 1400 });
  assert.equal((await call("GET", "/api/loans/", { token: bob.token })).body.count, 0);
  for (const [method, path] of [["GET", `/api/loans/${ids[0]}/`], ["POST", `/api/loans/${ids[0]}/return/`]]) {
    const hidden = await call(method, path, { token: bob.token, ...(method === "POST" ? { body: { today: "2026-05-02" } } : {}) });
    assert.deepEqual([hidden.status, hidden.body], [404, { detail: "No Loan matches the given query." }]);
  }
});
