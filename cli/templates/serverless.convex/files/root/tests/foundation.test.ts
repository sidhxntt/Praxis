// The foundation suite (the Convex mirror of supabase/tests/00_foundation_test.sql).
// It locks down what every Convex project here must keep true:
//   1. every table is either private (no client can reach it) or owned by a
//      feature whose tests cover success, unauthenticated and another user;
//   2. every public function and HTTP route carries a @praxis:auth marker, and
//      every public function declares args and returns validators;
//   3. only handler.ts files (and the two foundation stores) reach the
//      database; the private tables are unreachable from clients, the limiter
//      allows exactly `limit` per window, and an idempotent replay returns the
//      first result;
//   4. the HTTP routes answer with the shared error envelope.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { internal } from "../convex/_generated/api";
import { requestFingerprint, withIdempotency } from "../convex/_shared/idempotency";
import { takeRateLimitSlot, windowStart } from "../convex/_shared/rateLimit";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

const CONVEX_DIR = fileURLToPath(new URL("../convex/", import.meta.url));
const AUTH_MARKER = /^\s*\/\/ @praxis:auth (user|webhook|operator|public \S.*)$/;

/** Tables only foundation code may touch. Add a table here only if no client may ever reach it. */
const PRIVATE_TABLES = ["rateLimits", "idempotencyKeys"] as const;
/** The only files allowed to use the private tables. */
const PRIVATE_TABLE_FILES = ["_shared/rateLimit.ts", "_shared/idempotency.ts"];
/**
 * Database access in source text, however the context is named: `x.db`,
 * `x?.db`, `x["db"]`, and `db` in a destructuring (`({ db }) =>`,
 * `const { db: d } = ctx`). ESLint's praxis/no-db-outside-handler is the
 * full check (it also follows types); this is the backstop when lint is skipped.
 */
const DATABASE_ACCESS = /\.\s*db\b|\[\s*["'`]db["'`]\s*\]|[{,]\s*db\s*[,}:=]/;

type RegisteredFunction = {
  isPublic?: boolean;
  isInternal?: boolean;
  isQuery?: boolean;
  isMutation?: boolean;
  isAction?: boolean;
  exportArgs?: () => string;
  exportReturns?: () => string;
};

function sourceFiles(dir = CONVEX_DIR): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === "_generated" ? [] : sourceFiles(full);
    return name.endsWith(".ts") ? [relative(CONVEX_DIR, full).split("\\").join("/")] : [];
  });
}

function read(file: string): string {
  return readFileSync(join(CONVEX_DIR, file), "utf8");
}

/** Every function module with its exports, as Convex deploys them (two-dot files excluded). */
async function functionModules(): Promise<Array<{ file: string; exports: Record<string, unknown> }>> {
  const entries = Object.entries(modules).filter(([path]) => !path.startsWith("./_generated/"));
  return await Promise.all(
    entries.map(async ([path, load]) => ({
      file: path.slice(2),
      exports: (await load()) as Record<string, unknown>,
    })),
  );
}

async function publicFunctions() {
  const found: Array<{ file: string; name: string; fn: RegisteredFunction }> = [];
  for (const { file, exports } of await functionModules()) {
    for (const [name, value] of Object.entries(exports)) {
      const fn = value as RegisteredFunction;
      if (fn?.isPublic && (fn.isQuery || fn.isMutation || fn.isAction)) found.push({ file, name, fn });
    }
  }
  return found;
}

function markerAbove(source: string, pattern: RegExp): Array<string | null> {
  const lines = source.split("\n");
  return lines.flatMap((line, index) => {
    if (!pattern.test(line)) return [];
    let previous = index - 1;
    while (previous >= 0 && /^\s*\/\/ /.test(lines[previous]!) && !AUTH_MARKER.test(lines[previous]!)) previous -= 1;
    return [previous >= 0 && AUTH_MARKER.test(lines[previous]!) ? lines[previous]!.trim() : null];
  });
}

describe("tables", () => {
  const tables = Object.keys(schema.tables);

  it("every table is private or owned by a feature handler", () => {
    const handlers = sourceFiles().filter((file) => file.endsWith("/handler.ts"));
    for (const table of tables) {
      if ((PRIVATE_TABLES as readonly string[]).includes(table)) continue;
      const owners = handlers.filter((file) => read(file).includes(`"${table}"`));
      expect(owners, `table "${table}" is used by no convex/<feature>/handler.ts`).not.toEqual([]);
    }
  });

  it("every feature table has success, unauthenticated and another-user tests for each public function", async () => {
    const functions = await publicFunctions();
    for (const table of tables.filter((name) => !(PRIVATE_TABLES as readonly string[]).includes(name))) {
      for (const handler of sourceFiles().filter((file) => file.endsWith("/handler.ts") && read(file).includes(`"${table}"`))) {
        const feature = handler.split("/")[0]!;
        const testFile = `${feature}/handler.test.ts`;
        expect(sourceFiles(), `${testFile} is missing`).toContain(testFile);
        const tests = read(testFile);
        for (const { file, name } of functions.filter((entry) => entry.file.startsWith(`${feature}/`))) {
          const label = `${feature}.${file.split("/")[1]!.replace(/\.ts$/, "")}.${name}`;
          const start = tests.indexOf(`describe("${label}"`);
          expect(start, `${testFile} has no describe("${label}") block`).toBeGreaterThanOrEqual(0);
          const next = tests.indexOf("\ndescribe(", start + 1);
          const block = tests.slice(start, next === -1 ? undefined : next);
          expect(block, `${label}: no unauthenticated test`).toMatch(/it\("[^"]*unauthenticated/);
          expect(block, `${label}: no other-user test`).toMatch(/it\("[^"]*another user/);
          expect((block.match(/\bit\(/g) ?? []).length, `${label}: needs a success test too`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it("private tables are touched only by foundation code", () => {
    for (const file of sourceFiles().filter((name) => !name.endsWith(".test.ts") && name !== "schema.ts")) {
      if (PRIVATE_TABLE_FILES.includes(file)) continue;
      for (const table of PRIVATE_TABLES) {
        expect(read(file).includes(`"${table}"`), `${file} names the private table "${table}"`).toBe(false);
      }
    }
  });

  it("only handler.ts files and the two foundation stores reach the database", () => {
    for (const file of sourceFiles().filter((name) => !name.endsWith(".test.ts"))) {
      if (file.endsWith("/handler.ts") || PRIVATE_TABLE_FILES.includes(file)) continue;
      const code = read(file)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      const found = DATABASE_ACCESS.exec(code)?.[0];
      expect(found, `${file} reaches the database outside a handler.ts (${found})`).toBeUndefined();
    }
  });

  it("no public function exists in the foundation files that own private tables", async () => {
    for (const { file, exports } of await functionModules()) {
      if (!PRIVATE_TABLE_FILES.includes(file)) continue;
      for (const [name, value] of Object.entries(exports)) {
        expect((value as RegisteredFunction)?.isPublic, `${file}:${name} must be internal`).not.toBe(true);
      }
    }
  });
});

describe("public functions", () => {
  it("there is at least one, and each declares args and returns validators", async () => {
    const functions = await publicFunctions();
    expect(functions.length).toBeGreaterThan(0);
    for (const { file, name, fn } of functions) {
      expect(JSON.parse(fn.exportArgs!()), `${file}:${name} has no args validator`).not.toEqual({ type: "any" });
      expect(fn.exportReturns!(), `${file}:${name} has no returns validator`).not.toBe("null");
    }
  });

  it("each carries a @praxis:auth marker directly above it", async () => {
    for (const { file, name } of await publicFunctions()) {
      const [marker] = markerAbove(read(file), new RegExp(`^export const ${name}\\b`));
      expect(marker, `${file}:${name} has no // @praxis:auth <mode> marker`).toBeTruthy();
    }
  });

  it("each HTTP route carries a @praxis:auth marker", async () => {
    const http = (await import("../convex/http")).default;
    const markers = markerAbove(read("http.ts"), /^http\.route\(/);
    expect(markers.length).toBe(http.getRoutes().length);
    expect(markers.every((marker) => marker !== null), "an http.route() has no @praxis:auth marker").toBe(true);
  });
});

describe("rate limiter", () => {
  it("allows exactly `limit` requests per window, then the next window starts fresh", async () => {
    const t = convexTest(schema, modules);
    const args = { policyKey: "test.policy", subjectHash: "a".repeat(64), windowSeconds: 60, limit: 3 };
    const now = windowStart(Date.UTC(2026, 0, 1, 12), 60);
    const results = await t.run(async (ctx) => {
      const taken = [];
      for (let attempt = 0; attempt < 4; attempt += 1) taken.push(await takeRateLimitSlot(ctx, args, now + attempt));
      taken.push(await takeRateLimitSlot(ctx, args, now + 60_000));
      return taken;
    });
    expect(results.map((result) => result.allowed)).toEqual([true, true, true, false, true]);
    expect(results.map((result) => result.remaining)).toEqual([2, 1, 0, 0, 2]);
    expect(results[3]!.retryAfter).toBeGreaterThan(0);
  });

  it("is reachable only as an internal mutation", async () => {
    const t = convexTest(schema, modules);
    const result = await t.mutation(internal._shared.rateLimit.takeRateLimit, {
      policyKey: "test.policy",
      subjectHash: "b".repeat(64),
      windowSeconds: 60,
      limit: 1,
    });
    expect(result.allowed).toBe(true);
    const { takeRateLimit } = await import("../convex/_shared/rateLimit");
    expect((takeRateLimit as RegisteredFunction).isInternal).toBe(true);
    expect((takeRateLimit as RegisteredFunction).isPublic).toBeUndefined();
  });

  it("answers rate_limited once a user exceeds the notes.create policy", async () => {
    const t = convexTest(schema, modules).withIdentity({ subject: "user_rate_limited" });
    const { api } = await import("../convex/_generated/api");
    const { limits } = await import("../convex/_shared/config");
    const { limit } = limits.rateLimits["notes.create"];
    for (let index = 0; index < limit; index += 1) {
      await t.mutation(api.notes.mutations.create, { title: `Note ${index}`, body: "" });
    }
    await expect(t.mutation(api.notes.mutations.create, { title: "One too many", body: "" })).rejects.toEqual(
      expect.objectContaining({ data: expect.objectContaining({ code: "rate_limited", status: 429 }) }),
    );
  });
});

describe("idempotency store", () => {
  it("returns the first result on replay and refuses a different request under the same key", async () => {
    const t = convexTest(schema, modules);
    let runs = 0;
    const work = async () => ({ value: ++runs });
    const replayKey = ["replay", "test", "0001"].join("-").padEnd(16, "0");
    const options = { scope: "test.scope", key: replayKey, request: { amount: 1 } };
    const first = await t.run(async (ctx) => await withIdempotency(ctx, options, work));
    const replay = await t.run(async (ctx) => await withIdempotency(ctx, options, work));
    expect(replay).toEqual(first);
    expect(runs).toBe(1);
    await expect(
      t.run(async (ctx) => await withIdempotency(ctx, { ...options, request: { amount: 2 } }, work)),
    ).rejects.toEqual(expect.objectContaining({ data: expect.objectContaining({ code: "idempotency_conflict", status: 409 }) }));
  });

  it("rejects keys outside ^[A-Za-z0-9_-]{16,128}$", async () => {
    const t = convexTest(schema, modules);
    await expect(
      t.run(async (ctx) => await withIdempotency(ctx, { scope: "s", key: "short", request: null }, async () => null)),
    ).rejects.toEqual(expect.objectContaining({ data: expect.objectContaining({ code: "validation_failed" }) }));
  });

  it("fingerprints canonically: key order does not matter", async () => {
    expect(await requestFingerprint({ a: 1, b: { c: 2, d: 3 } })).toBe(
      await requestFingerprint({ b: { d: 3, c: 2 }, a: 1 }),
    );
  });

  it("deletes expired keys and expired rate-limit windows", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert("idempotencyKeys", { scope: "s", key: "k".repeat(16), fingerprint: "f", resultJson: "null", expiresAt: 0 });
      await ctx.db.insert("rateLimits", { policyKey: "p", subjectHash: "h", windowStartedAt: 0, count: 1 });
    });
    expect(await t.mutation(internal._shared.idempotency.deleteExpired, {})).toBe(1);
    expect(await t.mutation(internal._shared.rateLimit.deleteExpiredWindows, {})).toBe(1);
  });
});

describe("http routes", () => {
  const secret = process.env.WEBHOOK_SECRET ?? "";
  const event = { eventId: "evt_foundation_00001", providerRequestId: "provider-request-foundation", verdict: "approved" };
  const post = (t: ReturnType<typeof convexTest>, body: unknown, headers: Record<string, string> = {}) =>
    t.fetch("/webhooks/review", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  it("GET /health answers 200 with a request id", async () => {
    const response = await convexTest(schema, modules).fetch("/health", { method: "GET" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("X-Request-ID")).toBeTruthy();
  });

  it("the webhook refuses a missing or wrong secret before reading the body", async () => {
    const t = convexTest(schema, modules);
    const attempts: Array<Record<string, string>> = [{}, { "X-Webhook-Secret": "wrong" }];
    for (const headers of attempts) {
      const response = await post(t, "not even json", headers);
      expect(response.status).toBe(401);
      const body = (await response.json()) as { error: Record<string, unknown> };
      expect(body.error).toMatchObject({ status: 401, code: "unauthenticated", details: null });
      expect(body.error.requestId).toEqual(expect.any(String));
    }
  });

  it("the webhook validates the body and answers with field details", async () => {
    const t = convexTest(schema, modules);
    const response = await post(t, { eventId: "short" }, { "X-Webhook-Secret": secret });
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string; details: Record<string, string[]> } };
    expect(body.error.code).toBe("validation_failed");
    expect(Object.keys(body.error.details).sort()).toEqual(["eventId", "providerRequestId", "verdict"]);
  });

  it("the webhook refuses a non-JSON content type", async () => {
    const t = convexTest(schema, modules);
    const response = await t.fetch("/webhooks/review", {
      method: "POST",
      headers: { "Content-Type": "text/plain", "X-Webhook-Secret": secret },
      body: JSON.stringify(event),
    });
    expect(response.status).toBe(415);
  });

  it("a redelivered event replays its first result; a changed one under the same id conflicts", async () => {
    const t = convexTest(schema, modules);
    const headers = { "X-Webhook-Secret": secret };
    const first = await post(t, event, headers);
    expect(first.status).toBe(200);
    expect(await (await post(t, event, headers)).json()).toEqual(await first.json());
    const conflicting = await post(t, { ...event, verdict: "rejected" }, headers);
    expect(conflicting.status).toBe(409);
    expect(((await conflicting.json()) as { error: { code: string } }).error.code).toBe("idempotency_conflict");
  });
});
