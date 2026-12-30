import assert from "node:assert/strict";
import { test } from "node:test";
import { call, member, staff, tool } from "./client.mjs";

test("staff keep the catalog", async () => {
  const token = await staff();
  const made = await call("POST", "/api/tools/", { token, body: { name: "Drill", kind: "power", day_cents: 300 } });
  assert.equal(made.status, 201);
  assert.match(made.body.code, /^T-[A-Z2-9]{8}$/);
  assert.deepEqual([made.body.deposit_cents, made.body.retired], [3000, false]);
  const path = `/api/tools/${made.body.id}/`;
  assert.equal((await call("PATCH", path, { token, body: { day_cents: 400 } })).body.deposit_cents, 4000);
  assert.equal((await call("PUT", path, { token, body: { name: "Big drill", kind: "hand", day_cents: 100 } })).body.deposit_cents, 400);
  assert.deepEqual((await call("PATCH", path, { token, body: { day_cents: 49 } })).body, { day_cents: ["Ensure this value is greater than or equal to 50."] });
  assert.equal((await call("DELETE", path, { token })).status, 204);
  assert.deepEqual((await call("GET", path, { token })).body, { detail: "No Tool matches the given query." });
});

test("a member reads it and changes nothing", async () => {
  const [ada, admin] = [await member(), await staff()];
  const saw = await tool(admin, "Tenon saw");
  assert.equal((await call("GET", `/api/tools/${saw.id}/`, { token: ada.token })).body.name, "Tenon saw");
  for (const method of ["PUT", "PATCH", "DELETE"]) {
    const refused = await call(method, `/api/tools/${saw.id}/`, { token: ada.token, body: {} });
    assert.deepEqual([refused.status, refused.body], [403, { detail: "Only staff may change the catalog." }]);
  }
  assert.equal((await call("POST", `/api/tools/${saw.id}/retire/`, { token: ada.token })).status, 403);
});

test("the list has pages, a filter and a search", async () => {
  const token = await staff();
  for (const name of ["Rake 1", "Rake 2", "Rake 3", "Rake 4", "Rake 5", "Rake 6", "Rake 7"]) await tool(token, name, { kind: "garden" });
  const page = (await call("GET", "/api/tools/?kind=garden&q=rake")).body;
  assert.deepEqual([page.count, page.previous, page.results.map((item) => item.name)], [7, null, ["Rake 1", "Rake 2", "Rake 3", "Rake 4", "Rake 5"]]);
  assert.match(page.next, /\/api\/tools\/\?kind=garden&page=2&q=rake$/);
  const next = (await call("GET", "/api/tools/?kind=garden&q=rake&page=2")).body;
  assert.deepEqual([next.next, next.results.length], [null, 2]);
  assert.equal((await call("GET", "/api/tools/?size=6&kind=garden")).body.results.length, 6);
  assert.equal((await call("GET", `/api/tools/?q=${page.results[0].code.toLowerCase()}`)).body.count, 1);
  assert.equal((await call("GET", "/api/tools/?kind=nothing")).status, 400);
  assert.match((await call("GET", "/api/", { token })).body.tools, /\/api\/tools\/$/);
});

test("a tool that is retired leaves the list, unless someone has it", async () => {
  const [ada, token] = [await member(), await staff()];
  const plane = await tool(token, "Jack plane");
  const loan = (await call("POST", "/api/loans/", { token: ada.token, body: { tool: plane.id, starts_on: "2026-05-01", days: 2 } })).body;
  const refused = await call("POST", `/api/tools/${plane.id}/retire/`, { token });
  assert.deepEqual([refused.status, refused.body], [400, { detail: "Someone has this tool at home." }]);
  await call("POST", `/api/loans/${loan.id}/return/`, { token: ada.token, body: { today: "2026-05-02" } });
  assert.equal((await call("POST", `/api/tools/${plane.id}/retire/`, { token })).body.retired, true);
  assert.equal((await call("GET", "/api/tools/?q=jack")).body.count, 0);
});
