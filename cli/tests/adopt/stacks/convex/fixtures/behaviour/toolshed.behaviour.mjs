import assert from "node:assert/strict";
import { test } from "node:test";

const url = process.env.BASE_URL;
const REFUSED = 560;

/** Calls a function by its path, as this member or as nobody. */
async function call(name, args = {}, member) {
  const response = await fetch(`${url}/api/run/${name.replace(":", "/")}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(member && { "x-test-identity": JSON.stringify({ subject: member }) }) },
    body: JSON.stringify({ args, format: "json" }),
  });
  return { ...(await response.json()), status: response.status };
}
const ok = async (...given) => {
  const answer = await call(...given);
  assert.equal(answer.status, 200, `${given[0]}: ${answer.errorMessage}`);
  return answer.value;
};
const refused = async (code, ...given) => {
  const answer = await call(...given);
  assert.equal(answer.status, REFUSED);
  assert.equal(answer.errorData?.code, code);
};
const names = ["Drill", "Saw", "Ladder", "Vice", "Plane", "Spade"];

test("nobody can use the shed without signing in, but anyone may look", async () => {
  for (const name of ["tools:mine", "loans:mine", "memberNotes:get", "admin/reports:totals"]) await refused("SIGN_IN", name);
  await refused("SIGN_IN", "tools:add", { name: "Drill", dailyFee: 1 });
  await refused("SIGN_IN", "memberNotes:set", { text: "x" });
  assert.deepEqual(await ok("tools:catalogue"), []);
});

test("a tool is added, listed, lent, given back and retired", async () => {
  const ids = [];
  for (const [index, name] of names.entries()) ids.push(await ok("tools:add", { name: ` ${name} `, dailyFee: 100 * (index + 1) }, "ann"));
  await refused("BAD_INPUT", "tools:add", { name: " x ", dailyFee: 1 }, "ann");
  await refused("BAD_INPUT", "tools:add", { name: "Rake", dailyFee: -1 }, "ann");
  assert.equal((await call("tools:add", { name: 3 }, "ann")).status, REFUSED);

  const mine = await ok("tools:mine", {}, "ann");
  assert.deepEqual(mine.map((tool) => tool.name), [...names].reverse());
  assert.equal(mine[0].ownerId, "ann");
  assert.deepEqual(await ok("tools:mine", {}, "ben"), []);
  assert.deepEqual((await ok("tools:catalogue")).map((tool) => tool.name), [...names].sort());

  const lent = [];
  for (const [index, toolId] of ids.entries()) lent.push(await ok("loans:borrow", { toolId, days: index + 5 }, "ben"));
  assert.deepEqual(lent.map((loan) => loan.fee), [500, 1200, 1890, 2880, 4050, 5400]);
  await refused("ON_LOAN", "loans:borrow", { toolId: ids[0], days: 1 }, "cat");
  await refused("BAD_INPUT", "loans:borrow", { toolId: ids[0], days: 31 }, "cat");
  await refused("BAD_INPUT", "loans:borrow", { toolId: ids[0], days: 0 }, "cat");
  await refused("SIGN_IN", "loans:borrow", { toolId: ids[0], days: 1 });

  await refused("SIGN_IN", "loans:giveBack", { id: lent[0].id });
  await refused("NOT_YOURS", "loans:giveBack", { id: lent[0].id }, "ann");
  assert.equal(await ok("loans:giveBack", { id: lent[0].id }, "ben"), null);
  const loans = await ok("loans:mine", {}, "ben");
  assert.equal(loans.length, 6);
  assert.equal(typeof loans.at(-1).returnedAt, "number");
  assert.equal(loans[0].returnedAt, undefined);
  // Its owner borrows for nothing.
  assert.equal((await ok("loans:borrow", { toolId: ids[0], days: 30 }, "ann")).fee, 0);

  assert.deepEqual(await ok("admin/reports:totals", {}, "ann"), { tools: 6, loans: 7, earned: 15920 });
  await refused("SIGN_IN", "tools:retire", { id: ids[1] });
  await refused("NOT_YOURS", "tools:retire", { id: ids[1] }, "ben");
  assert.equal(await ok("tools:retire", { id: ids[1] }, "ann"), null);
  assert.equal((await ok("tools:catalogue")).length, 5);
});

test("only its owner prints a label", async () => {
  const id = await ok("tools:add", { name: "Level", dailyFee: 50 }, "eva");
  assert.deepEqual(await ok("labels:print", { id, copies: 12 }, "eva"), { text: "LEVEL / property of eva", copies: 10 });
  await refused("NOT_YOURS", "labels:print", { id, copies: 1 }, "ben");
  await refused("SIGN_IN", "labels:print", { id, copies: 1 });
});

test("a member's note is their own", async () => {
  assert.equal(await ok("memberNotes:get", {}, "ann"), "");
  await ok("memberNotes:set", { text: "bring the drill back" }, "ann");
  await ok("memberNotes:set", { text: "done" }, "ann");
  assert.equal(await ok("memberNotes:get", {}, "ann"), "done");
  assert.equal(await ok("memberNotes:get", {}, "ben"), "");
});

test("the shed's own routes", async () => {
  const status = await fetch(`${url}/status`);
  assert.deepEqual([status.status, await status.json()], [200, { open: true }]);
  const post = (body, key) => fetch(`${url}/hooks/box`, { method: "POST", headers: key ? { "x-box-key": key } : {}, body: JSON.stringify(body) });
  assert.equal((await post({ toolId: "x" })).status, 403);
  const toolId = await ok("tools:add", { name: "Hammer", dailyFee: 10 }, "fay");
  await ok("loans:borrow", { toolId, days: 2 }, "gus");
  const put = await post({ toolId }, "for-tests-only");
  assert.deepEqual([put.status, await put.json()], [200, { found: true }]);
  assert.equal((await post({ toolId }, "for-tests-only")).status, 404);
});
