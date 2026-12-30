import { cp } from "node:fs/promises";
import path from "node:path";
import prettier from "prettier";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdoptReport, formatAdopt } from "../../src/adopt/adopt";
import { handOver, unrecordedLogic } from "../../src/adopt/handover";
import { compareLogic, LogicDifference, logicMarkdown, LogicReport } from "../../src/adopt/logic";
import { readTypescript } from "../../src/adopt/logicTypescript";
import type { ServerState as AdoptionState } from "../../src/adopt/server";
import { movedLogic } from "../../src/adopt/stacks/express/checks";
import { finishedSteps, handoverSteps, moveSteps } from "../../src/adopt/stacks/express/steps";
import { LOGIC_RULE } from "../../src/adopt/steps";
import type { Tree } from "../../src/lifecycle/tree";
import { composeServed } from "../../src/adopt/foundation";
import { validateConfig } from "../../src/config/schema";
import { adoptedByHand } from "./handAdopted";
import { cleanupScratch, commit, expectValid, git, read, scratch, write } from "./helpers";

/*
 * What stage 3 did to the business logic: the flat Express API adopted by hand
 * is a faithful move, so little is left to read, and every edit planted in it
 * must be named.
 */

afterAll(cleanupScratch);

/** The list as lines: "changed condition: a > 1 -> a >= 1". */
const lines = (report: LogicReport): string[] => report.functions.flatMap((item) => item.differences.map((difference) => `${item.name}: ${line(difference)}`));
const line = ({ kind, before, after }: LogicDifference) => (before === null ? `new ${kind}: ${after}` : after === null ? `gone ${kind}: ${before}` : `changed ${kind}: ${before} -> ${after}`);

/** Compares files that are given as text. */
function compare(before: Record<string, string>, after: Record<string, string>): string[] {
  const units = (files: Record<string, string>) => Object.entries(files).flatMap(([file, text]) => readTypescript(file, text));
  return lines(compareLogic({ before: units(before), after: units(after), known: [] }));
}

describe("the flat API, adopted by hand", () => {
  let root: string;
  let state: AdoptionState;
  let foundation: Tree;
  let faithful: LogicReport;

  beforeAll(async () => {
    const adopted = await adoptedByHand();
    root = adopted.root;
    commit(root, "adopted");
    state = { ...adopted.state, startCommit: git(root, "rev-parse", "main").trim() };
    foundation = await composeServed(validateConfig(state.config), state);
    faithful = await movedLogic(root, state, foundation);
  }, 120_000);

  it("leaves a short list after a faithful move, and only of what the move did change", () => {
    expect(faithful).toMatchObject({ compared: 17, unread: [] });
    expect(faithful.same + faithful.moved).toBeGreaterThanOrEqual(10);
    expect(lines(faithful).sort()).toEqual([
      // By hand, the id is read instead of the user, the wrong type gets its own check, and dotenv is gone.
      "POST /api/login: gone condition: !user",
      "POST /api/orders: new condition: typeof price !== \"number\"",
      "POST /api/users: new condition: (await db.user.findUnique({ where: { email }, select: { id: true } })) !== null",
      "POST /api/users: new condition: name === undefined",
      "a function without a name: changed text: \"listening on ${…}\" -> \"listening\"",
      "loadConfig: new condition: key !== \"JWT_SECRET\"",
      "requireUser: new condition: id === undefined",
      "signToken: new condition: id === undefined",
      "starting while the database is away, which worked: new call: lifecycle.register(createDatabase())", // Taken over with Praxis's files, as the limits below.
      "the code outside its functions: gone call: config()",
      "the code outside its functions: gone field: override: true",
      "the code outside its functions: gone field: quiet: true",
      "the code outside its functions: gone text: \"JWT_SECRET is not set\"",
      "the limits on the database, which had none: new number: DATABASE_CONNECT_TIMEOUT_MS: 5000",
      "the limits on the database, which had none: new number: DATABASE_STATEMENT_TIMEOUT_MS: 5000",
      "the timeouts of the HTTP server: changed number: headersTimeout: 60000 (Node's own) -> HTTP_HEADERS_TIMEOUT_MS: 10000",
      "the timeouts of the HTTP server: changed number: requestTimeout: 300000 (Node's own) -> HTTP_REQUEST_TIMEOUT_MS: 30000",
    ]);
  });

  it.each([
    ["a comparison operator", "src/modules/orders/schemas.ts", 'typeof title !== "string"', 'typeof title === "string"', 'POST /api/orders: changed condition: typeof title !== "string" -> typeof title === "string"'],
    ["a joining operator", "src/modules/users/schemas.ts", 'typeof email !== "string" ||', 'typeof email !== "string" &&', 'POST /api/users: changed condition: typeof email !== "string" (with ||) -> typeof email !== "string" (with &&)'],
    ["a constant in a calculation", "src/modules/orders/money.ts", "cents / 100", "cents / 1000", "formatPrice: changed calculation: cents / 100 -> cents / 1000"],
    ["a constant in an option", "src/modules/auth/service.ts", 'expiresIn: "1h"', 'expiresIn: "24h"', 'signToken: changed text: "1h" -> "24h"'],
    ["a number given to a method", "src/modules/orders/money.ts", "toFixed(2)", "toFixed(3)", "formatPrice: changed number: toFixed(): 2 -> toFixed(): 3"],
    ["the status beside a message", "src/modules/orders/errors.ts", 'super(404, "no such order")', 'super(400, "no such order")', 'GET /api/orders/:id: changed text: 404 "no such order" -> 400 "no such order"'],
    ["a field of a select", "src/modules/users/repository.ts", "email: true, name: true }", "email: true }", "GET /api/users: gone field: select.name: true"],
    ["a condition of a query", "src/modules/orders/repository.ts", "where: { ownerId }, ", "", "GET /api/orders: gone field: where.ownerId"],
    ["the order of a query", "src/modules/orders/repository.ts", 'orderBy: { id: "asc" }', 'orderBy: { id: "desc" }', 'GET /api/orders: changed text: "asc" -> "desc"'],
    ["a query", "src/modules/orders/repository.ts", "db.order.findUnique(", "db.order.findFirst(", "GET /api/orders/:id: changed query: order.findUnique() -> order.findFirst()"],
    ["a check", "src/modules/orders/service.ts", "    if (!row) throw new OrderNotFoundError();\n", "", "POST /api/orders/:id/close: gone condition: !order"],
    ["a check whose message stays in errors.ts", "src/modules/users/service.ts", "      if (await users.emailExists(input.email)) throw new EmailTakenError();\n", "", 'POST /api/users: gone text: 409 "email is taken"'],
    ["an error message", "src/modules/users/errors.ts", "email is taken", "this email is taken", 'POST /api/users: changed text: 409 "email is taken" -> 409 "this email is taken"'],
    ["a call", "src/modules/orders/service.ts", "price: formatPrice(row.price)", "price: String(row.price)", "shown: gone call: formatPrice()"],
  ])("names a planted edit of %s", async (_what, file, from, to, expected) => {
    const text = await read(root, file);
    expect(text.split(from)).toHaveLength(2);
    await write(root, { [file]: text.replace(from, () => to) });
    try {
      const found = lines(await movedLogic(root, state, foundation)).filter((item) => !lines(faithful).includes(item));
      expect(found).toContain(expected);
    } finally {
      await write(root, { [file]: text });
    }
  });

  it("does not list formatting, comments, types, renamed variables or a reformatted file", async () => {
    const file = "src/modules/orders/service.ts";
    const text = await read(root, file);
    const other = `// moved\n${text.replace(/\brow\b/g, "found").replace(/"/g, "'").replace("): Promise<OrderRow> =>", ") =>").replace("if (!found) throw new OrderNotFoundError();", "if (!found) {\n      throw new OrderNotFoundError();\n    }")}`;
    await write(root, { [file]: other });
    try {
      expect(lines(await movedLogic(root, state, foundation))).toEqual(lines(faithful));
    } finally {
      await write(root, { [file]: text });
    }
  });

  it("compares only the project's folder, and names files inside it", async () => {
    const adopted = await adoptedByHand("server");
    commit(adopted.root, "adopted");
    const report = await movedLogic(adopted.root, { ...adopted.state, startCommit: git(adopted.root, "rev-parse", "main").trim() }, foundation);
    expect(lines(report)).toEqual(lines(faithful));
    expect(report.functions.map((item) => item.before?.file)).toEqual(faithful.functions.map((item) => item.before?.file));
  }, 60_000);

  it("leaves out generated files only, not a file whose comment asks not to edit something", async () => {
    const start = (text: string) => ({ "src/price.ts": `${text}\nexport const price = (n: number) => (n > 100 ? n * 0.9 : n);\n` });
    for (const [comment, expected] of [
      ["// Do not modify the order of these rules.", ["price: changed condition: n > 100 -> n > 1000"]],
      ["// This file was automatically generated. DO NOT EDIT.", []],
      ["/* @generated by a tool */", []],
    ] as const) {
      const other = path.join(await scratch(), "prices");
      await write(other, start(comment));
      git(other, "init", "--quiet");
      commit(other, "old");
      const startCommit = git(other, "rev-parse", "HEAD").trim();
      await write(other, { "src/price.ts": start(comment)["src/price.ts"].replace("> 100", "> 1000") });
      commit(other, "new");
      expect(lines(await movedLogic(other, { startCommit, apiPrefix: "" }, new Map())), comment).toEqual(expected);
    }
  });

  it("puts the list in the decision record, and says at the end which entries it lacks", async () => {
    const copy = path.join(await scratch(), "orders-api");
    await cp(root, copy, { recursive: true });
    const [file, { contents }] = [...await handOver(copy, state, undefined, [], faithful)].find(([name]) => name.endsWith("-adopt-praxis.md"))!;
    const text = contents.toString("utf8");
    expect(text).toContain(`## Code to read\n\nThe adoption moves and splits code and does not change what it decides.`);
    expect(text).toContain("- `POST /api/login`, src/app.ts:15, now src/modules/auth/routes.ts:12\n  - Gone, condition: `!user` (was src/app.ts:17).");
    expect(await prettier.check(text, { parser: "markdown", printWidth: 100 })).toBe(true);
    // A record without a list has no such section.
    expect(await read(root, "docs/decisions/0002-adopt-praxis.md")).not.toContain("Code to read");

    await write(root, { "docs/decisions/9999-adopt-praxis.md": text });
    git(root, "add", "docs/decisions/9999-adopt-praxis.md");
    expect(await unrecordedLogic(root, faithful)).toEqual([]);
    const later: LogicReport = { ...faithful, functions: [{ name: "price", before: null, after: { file: "src/a.ts", line: 1 }, differences: [{ kind: "condition", before: null, after: "total > 100", file: "src/a.ts", line: 1, elsewhere: null }] }, ...faithful.functions] };
    expect(await unrecordedLogic(root, later)).toEqual([later.functions[0]]);
    expect(finishedSteps(await unrecordedLogic(root, later))[0]).toMatchObject({ file: "docs/decisions/", code: "- `price`, new: src/a.ts:1\n  - New condition: `total > 100` (src/a.ts:1)." });
    expect(finishedSteps()[0].do).toMatch(/^Commit\./);
  }, 60_000);

  it("states the rule before anything else, shows the list, and tells the agent to show it to the person", () => {
    expect(moveSteps(state, "/reference")[0].do).toContain(LOGIC_RULE);
    expect(LOGIC_RULE).toMatch(/^Move files, split them,.* Do not change business logic: no condition, calculation, query or message, .*leave it as it is and tell the person\.$/);
    expect(handoverSteps(state, [], undefined, faithful)[0].do).toMatch(/^Show the person the whole list of code to read/);
    expect(handoverSteps(state)[0].do).toMatch(/^Complete the adoption's decision record/);

    const report: AdoptReport = { ok: true, action: "next", project: root, stage: "handover", blockers: [], findings: [], coverage: [], logic: faithful, detected: null, config: null, changes: null, files: [], notes: [], steps: [] };
    expectValid(report);
    const text = formatAdopt(report);
    expect(text).toContain("Of 17 functions,");
    expect(text).toContain("Show the person this list:");
    expect(text).toContain("POST /api/login, src/app.ts:15, now src/modules/auth/routes.ts:12\n  Gone, condition: `!user` (was src/app.ts:17).");
  });
});

describe("the comparison", () => {
  const before = {
    "src/orders.ts": `
      export async function closeOrder(db: Db, id: number, userId: number): Promise<Order> {
        const order = await db.client.order.findUnique({ where: { id } });
        if (!order) throw new Error("no such order");
        if (order.ownerId !== userId && !order.shared) throw new Error("not yours");
        await charge(order);
        await notify(order.ownerId, \`Order \${order.id} is closed\`);
        return db.client.order.update({ where: { id }, data: { status: "closed", closedAt: new Date() } });
      }
      export const charge = async (order: Order) => pay(order.total * 1.2);
      export const notify = (to: number, text: string) => send(to, text);
      export function retired() {}
    `,
  };
  const after = {
    "src/orders/service.ts": `
      import { charge, notify } from "./money";
      export class Orders {
        constructor(private readonly repository: Repository) {}
        async closeOrder(id: number, user: number): Promise<Order> {
          const row = await this.repository.byId(id);
          if (!row) throw new Error("no such order");
          if (row.ownerId !== user && !row.shared) throw new Error("not yours");
          await charge(row);
          await notify(row.ownerId, \`Order \${row.id} is closed\`);
          return this.repository.close(id);
        }
      }
    `,
    "src/orders/repository.ts": `
      export const createRepository = (db: Db) => ({
        byId: (id: number) => db.client.order.findUnique({ where: { id } }),
        close(id: number) { return db.client.order.update({ where: { id }, data: { status: "closed", closedAt: new Date() } }); },
      });
    `,
    "src/orders/money.ts": `
      export const charge = async (order: Order) => pay(order.total * 1.2);
      export const notify = (to: number, text: string) => send(to, text);
      export function retired() {}
    `,
  };
  const edited = (file: keyof typeof after, from: string, to: string) => {
    expect(after[file].split(from)).toHaveLength(2);
    return compare(before, { ...after, [file]: after[file].replace(from, () => to) });
  };

  it("follows a function through the ones it was split into", () => {
    expect(compare(before, after)).toEqual([]);
  });

  it("names what a split lost or changed", () => {
    expect(edited("src/orders/service.ts", "row.ownerId !== user", "row.id !== user")).toEqual(["closeOrder: changed condition: order.ownerId !== userId -> row.id !== user"]);
    expect(edited("src/orders/service.ts", " && !row.shared", "")).toEqual(["closeOrder: gone condition: !order.shared"]);
    expect(edited("src/orders/service.ts", "          await charge(row);\n", "")).toEqual(["closeOrder: gone call: charge()"]);
    expect(edited("src/orders/service.ts", "is closed", "was closed")).toEqual(['closeOrder: changed text: "Order ${…} is closed" -> "Order ${…} was closed"']);
    expect(edited("src/orders/money.ts", "* 1.2", "+ 1.2")).toEqual(["charge: changed calculation: order.total * 1.2 -> order.total + 1.2"]);
    expect(edited("src/orders/repository.ts", ", closedAt: new Date()", "")).toEqual(["closeOrder: gone field: data.closedAt"]);
    expect(edited("src/orders/money.ts", "      export function retired() {}\n", "")).toEqual(["retired: gone function: retired"]);
  });

  it("follows code into a new helper that has the name of an old function in another folder", () => {
    const post = 'export function loadConfig(get) {\n  if (get("POST_ON") !== "yes") return null;\n  return { url: get("POST_URL"), size: 10 };\n}\n';
    const checks = '  const key = env.get("CALL_KEY");\n  if (!key) return';
    const work = Array.from({ length: 8 }, (_, index) => `  if (body.part${index} > ${index + 40}) return reply(${400 + index}, "part ${index} is too long");\n`).join("");
    const old = { "src/post/index.ts": post, "src/call/index.ts": `export async function call(req) {\n${checks} reply(500, "not set");\n  const body = await req.json();\n${work}  return send(key, body, 3);\n}\n` };
    const now = (helper: string) => ({
      "src/post/index.ts": post,
      "src/call/index.ts": `function loadConfig(env) {\n${helper} null;\n  return { key };\n}\nexport const deps = { config: () => loadConfig(env) };\n`,
      "src/call/handler.ts": `export async function call(req, deps) {\n  const config = deps.config();\n  if (!config) return reply(500, "not set");\n  const body = await req.json();\n${work}  return send(config.key, body, 3);\n}\n`,
    });
    expect(compare(old, now(checks)).filter((line) => line.includes("gone"))).toEqual([]);
    expect(compare(old, now(checks.replace("!key", "key.length < 9")))).toEqual(["call: new condition: key.length < 9"]);
  });

  it("does not take a condition that was turned round for another one that is new", () => {
    const old = { "src/a.ts": "export async function a(req) {\n  const url = read('URL');\n  if (!url) return reply(500);\n  const list = await find(url);\n  if (!list?.length) return reply(404);\n  if (list.length > 9) return reply(413);\n  return send(list);\n}\n" };
    const now = (from = "", to = "") => compare(old, { "src/b.ts": "export async function a(req, deps) {\n  const config = deps.config();\n  if (!config) return reply(500);\n  const list = await find(config.url);\n  if (!list?.length) return reply(404);\n  if (list.length > 9) return reply(413);\n  return send(list);\n}\n".replace(from, to), "src/c.ts": "export const deps = { config: () => {\n  const url = read('URL');\n  if (!url) return null;\n  return { url };\n} };\n" });
    expect(now().filter((line) => line.includes("list"))).toEqual([]);
    expect(now("!list?.length", "list?.length").join("\n")).toContain("changed condition: !list?.length -> list?.length");
    expect(now("list.length > 9", "list.length >= 9").join("\n")).toContain("changed condition: list.length > 9 -> list.length >= 9");
  });

  it("names one of several calls that change a value, when it is gone", () => {
    const old = { "src/a.ts": "export async function a(req) {\n  const { mail, name } = await req.json();\n  const address = String(mail).trim().toLowerCase();\n  if (name.trim().length < 3) return reply(400, 'name');\n  if (!address.includes('@')) return reply(400, 'mail');\n  return save(address, name.trim());\n}\n" };
    const moved = old["src/a.ts"].replace("  if (name", "  // Checked first.\n  if (name").replace("function a(req)", "function a(request)").replace("req.json", "request.json");
    expect(compare(old, { "src/b.ts": moved })).toEqual([]);
    expect(compare(old, { "src/b.ts": moved.replace("String(mail).trim()", "String(mail)") })).toEqual(["a: gone call: trim()"]);
  });

  it("names two effects that changed places", () => {
    const swapped = after["src/orders/service.ts"].replace("          await charge(row);\n", "").replace("is closed`);\n", "is closed`);\n          await charge(row);\n");
    expect(compare(before, { ...after, "src/orders/service.ts": swapped })).toEqual(["closeOrder: changed order: charge() before notify() -> notify() before charge()"]);
  });

  it("does not let a double hide a check that is gone", () => {
    const old = { "src/a.ts": "export function a(x: X) {\n  if (x.age < 18) throw new Error(\"too young\");\n  if (!x.name) throw new Error(\"no name\");\n  save(x.name);\n  if (x.age < 18) flag(x.id);\n  return x.id * 2;\n}\n" };
    expect(compare(old, { "src/b.ts": old["src/a.ts"].replace("  if (x.age < 18) flag(x.id);\n", "  flag(x.id);\n") })).toEqual(["a: gone condition: x.age < 18"]);
  });

  it("takes a constant for its value, and a condition with other brackets, quotes and types for the same", () => {
    expect(compare(
      { "src/a.ts": "export function a(list: string[], n: number) {\n  if (list.length > 20) throw new Error('too long')\n  return list.filter((x) => x !== 'a')\n}\n" },
      { "src/b/c.ts": "const MAX = 20;\nexport function a(items: readonly string[], n?: number): string[] {\n  // At most.\n  if ((items as string[]).length > MAX) {\n    throw new Error(\"too long\");\n  }\n  return items.filter(x => x !== \"a\");\n}\n" },
    )).toEqual([]);
  });

  it("names a check that no longer stands before a route's handler, and follows one that moved to the router", () => {
    const old = (guard: string) => ({
      "src/auth.ts": "export const requireAdmin = (req, res, next) => {\n  if (req.user.role !== 'admin') return res.status(403).json({ error: 'admins only' });\n  next();\n};\nexport const requireUser = (req, res, next) => {\n  if (!req.user) return res.status(401).json({ error: 'sign in' });\n  next();\n};\n",
      "src/orders.ts": `import { requireAdmin, requireUser } from "./auth";\nrouter.get("/orders", requireUser, listOrders);\nrouter.delete("/orders/:id", ${guard}async (req, res) => {\n  await db.order.delete({ where: { id: req.params.id } });\n  res.status(204).end();\n});\n`,
    });
    expect(compare(old("requireAdmin, "), old("requireAdmin, "))).toEqual([]);
    expect(compare(old("requireAdmin, "), old(""))).toEqual(["delete /orders/:id: gone call: requireAdmin()"]);
    expect(compare(old("requireAdmin, "), old("requireUser, "))).toEqual(["delete /orders/:id: gone call: requireAdmin()"]);
    expect(compare(old("[requireUser, requireAdmin], "), old("requireUser, "))).toEqual(["delete /orders/:id: gone call: requireAdmin()"]);
    // The module's router asks it for every route, under another name.
    expect(compare(old("requireAdmin, "), {
      "src/auth.ts": old("")["src/auth.ts"].replace("requireAdmin", "onlyAdmins"),
      "src/orders/routes.ts": "export function createRoutes(requireUser, onlyAdmins) {\n  const router = Router();\n  router.get('/orders', requireUser, listOrders);\n  router.use('/orders', onlyAdmins);\n  router.delete('/orders/:id', async (request, response) => {\n    await db.order.delete({ where: { id: request.params.id } });\n    response.status(204).end();\n  });\n  return router;\n}\n",
    })).toEqual([]);
    const limited = (before: string, after: string) => compare({ "src/ai.ts": `import { limiter } from "./limits";\nrouter.post("/chat", limiter, async (req, res) => {\n  res.json(await answer(req.body.text, 300));\n});\n`.replace("limiter, ", before) }, { "src/ai/routes.ts": `export function createRoutes(deps) {\n  const router = Router();\n${after}  router.post("/chat", async (req, res) => {\n    res.json(await answer(req.body.text, 300));\n  });\n  return router;\n}\n` });
    expect(limited("limiter, ", "  router.use('/chat', deps.limiter);\n")).toEqual([]);
    expect(limited("limiter, ", "")).toEqual(["post /chat: gone call: limiter()"]);
    // Taken off the router altogether: the function is still there, and nothing uses it.
    const admin = (use: string) => ({ "src/admin.ts": `const adminOnly = (req, res, next) => (req.token === "x" ? next() : next(unauthorized()));\nrouter.use(json());\n${use}router.get("/jobs", async (req, res) => {\n  res.json(await jobs(req.query.limit));\n});\n` });
    expect(compare(admin("router.use(adminOnly);\n"), admin(""))).toEqual(["adminOnly: gone call: adminOnly()"]);
    expect(compare(admin(""), admin(""))).toEqual([]);
    // What is sent to another service is not a check.
    expect(compare({ "src/a.ts": "export const pay = (body) => http.post('/charges', body, options);\n" }, { "src/b.ts": "export const pay = (charge) => http.post('/charges', charge, options);\n" })).toEqual([]);
  });

  it("names a check that no longer stops, and a fallback that is used for other values", () => {
    const old = { "src/a.ts": "export function a(x) {\n  if (!x.ok) return reply(400, 'not ok');\n  if (x.old) { warn(x.id); throw new Gone(); }\n  const size = x.size ?? 20;\n  return x.id * size;\n}\n" };
    const now = (from: string, to: string) => compare(old, { "src/b.ts": old["src/a.ts"].replace(from, () => to) });
    expect(now("return reply(", "reply(")).toEqual(["a: changed condition: !x.ok (then stops) -> !x.ok (then goes on)"]);
    expect(now(" throw new Gone();", "")).toEqual(["a: changed condition: x.old (then stops) -> x.old (then goes on)"]);
    expect(now("return reply(400, 'not ok');", "{\n    throw new Bad(400, 'not ok');\n  }")).toEqual([]);
    const nested = (end: string) => ({ "src/a.ts": `export function a(x) {\n  if (x.failed) {\n    if (x.code === 'P1') return reply(409);\n${end}  }\n  return x.id;\n}\n` });
    expect(compare(nested(""), { "src/b.ts": nested("")["src/a.ts"].replace("return reply(409);", "{\n      reply(409);\n      return;\n    }") })).toEqual([]);
    expect(now("?? 20", "|| 20")).toEqual(["a: changed number: size: 20 (with ??) -> size: 20 (with ||)"]);
  });

  it("reads a file with very many values", () => {
    const code = `export const codes = [${'"a",'.repeat(200_000)}];\n`;
    expect(compare({ "src/a.ts": code }, { "src/b.ts": `${code}// moved\n` })).toEqual([]);
  });

  it("does not repeat a text that may be a secret", () => {
    const text = compare({ "src/a.ts": 'export const connect = () => open("postgresql://app:hunter2@db/x", "sk1234567890abcdefXYZ");\n' }, { "src/b.ts": "export const connect = () => open(url, key);\nexport const isAdmin = (k: string) => k === 'sk9876543210abcdefXYZ' || k === \"it's sk1111111111abcdefXYZ\";\n" }).join("\n");
    expect(text).toContain("gone text: \"post… (");
    expect(text).toContain("new condition: k === 'sk98… (21 characters)'");
    expect(text).not.toMatch(/hunter2|abcdef/);
    // The name of a variable is none, though it has a digit.
    expect(compare({ "src/a.ts": 'export const name = () => read("SMS4YOU_SENDER_NUMBER", "AB12CD34EF56GH78_9");\n' }, { "src/b.ts": "export const name = () => read(key);\n" })).toEqual(['name: gone text: "SMS4YOU_SENDER_NUMBER"', 'name: gone text: "AB12… (18 characters)"']);
  });

  it("writes code with backticks the way a formatter leaves it", async () => {
    const list = (text: string) => {
      const units = (code: string) => readTypescript("src/a.ts", `export function a(x) {\n  ${code}\n  return x.id * 2;\n}\n`);
      return `${logicMarkdown(compareLogic({ before: units(`if (x.key === ${text}) return 1;`), after: units(""), known: [] }).functions)}\n`;
    };
    expect(list("`user:${x.id}`")).toContain("Gone, condition: `` x.key === `user:${x.id}` `` (was src/a.ts:2).");
    for (const text of ["`user:${x.id}`", "`a` + x.b", '"a `b` c"', '"a ``b`` c"', '"`"']) expect(await prettier.check(list(text), { parser: "markdown" }), text).toBe(true);
  });

  it("reads what a parser would read", () => {
    const facts = (code: string) => readTypescript("src/a.ts", code).flatMap((unit) => unit.facts.filter((fact) => fact.kind !== "call").map((fact) => `${fact.kind} ${fact.shown ?? fact.text}`));
    expect(facts("const a = new Map<string, Array<number>>(); const f = <T extends X = Y>(b: T): b is Z => b < 3 && b > (1);")).toEqual(["condition b < 3", "condition b > (1)"]);
    expect(facts("const half = (a: number) => a / 2 / /[/]x/.exec(b)!.length; type A = 'x' | 'y'; interface B { c: 'z' }")).toEqual(["text /[/]x/", "calculation a / 2 / /[/]x/.exec(b)!.length"]);
    expect(facts("switch (a) { case 'x': return null; default: b = c ? 'yes' : `no ${d === 1}`; }")).toEqual(["condition case 'x'", "result return null", "condition c", "text yes", "condition d === 1", "text no ${…}"]);
    expect(facts("import x from 'y';\nexport * from './z.js';\nawait import('./w.js');")).toEqual([]);
  });
});
