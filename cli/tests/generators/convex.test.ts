import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { expectedConvexGenerated } from "../../src/generators/convex/codegen";
import {
  generateFunction,
  generateInternal,
  generateJob,
  generateMigration,
  generateResource,
  GeneratorError,
  generateEndpoint,
} from "../../src/generators";
import { runArchitectureCheck } from "../../src/lifecycle/architecture";
import { cleanupScratch, generate } from "../lifecycle/helpers";
import { read, snapshot } from "./helpers";

/**
 * The Convex generators (patterns 3.9): what each writes, that convex/_generated
 * stays what npx convex codegen would write, that a second run refuses, and
 * that the architecture check still passes afterwards. The generated code's own
 * lint, type check and tests run in the runtime harness (convex targets) and
 * in praxiflow verify; here the project is not installed.
 */

afterAll(cleanupScratch);

async function convexProject(capabilities: string[] = []): Promise<string> {
  return generate(validateConfig({
    schemaVersion: 4,
    name: "app",
    shape: "backend",
    packageManager: "npm",
    backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" }, capabilities: { requested: capabilities } },
  }));
}

async function generatedIsCurrent(root: string): Promise<void> {
  const expected = await expectedConvexGenerated(root);
  for (const [file, contents] of Object.entries(expected)) expect(await read(root, file), file).toBe(contents);
}

describe("add resource on Convex", () => {
  it("writes the table, the feature files and the test, updates _generated, the record and the agent files", async () => {
    const root = await convexProject();
    const result = await generateResource("tasks", { cwd: root, fields: "title:string,done:boolean,dueAt:datetime?" });
    expect(result).toMatchObject({ ok: true, generator: "resource", module: "tasks", status: "written" });
    expect(result.summary.functions).toEqual([
      "tasks/queries:list",
      "tasks/queries:get",
      "tasks/mutations:create",
      "tasks/mutations:update",
      "tasks/mutations:remove",
      "tasks/internal:listForOwner",
    ]);
    expect(result.changes.map((change) => change.path)).toEqual(expect.arrayContaining([
      "convex/schema.ts",
      "convex/tasks/handler.ts",
      "convex/tasks/handler.test.ts",
      "convex/tasks/internal.ts",
      "convex/tasks/mutations.ts",
      "convex/tasks/queries.ts",
      "convex/_generated/api.d.ts",
      "convex/_shared/limits.json",
      "convex/CHANGES.md",
      "praxis.architecture.json",
      "AGENTS.md",
    ]));
    const schema = await read(root, "convex/schema.ts");
    expect(schema).toContain("  tasks: defineTable({\n    ownerId: v.string(),\n    title: v.string(),\n    done: v.boolean(),\n    dueAt: v.optional(v.number()),\n    updatedAt: v.number(),\n  })\n    .index(\"by_owner\", [\"ownerId\"]),\n  // @praxis:tables");
    const queries = await read(root, "convex/tasks/queries.ts");
    expect(queries.match(/\/\/ @praxis:auth user\nexport const/g)).toHaveLength(2);
    expect(await read(root, "convex/tasks/mutations.ts")).not.toMatch(/ctx\.db/);
    expect(await read(root, "convex/tasks/handler.ts")).toContain('withIndex("by_owner"');
    expect(JSON.parse(await read(root, "convex/_shared/limits.json")).rateLimits["tasks.create"]).toEqual({ windowSeconds: 60, limit: 30 });
    expect(await read(root, "convex/CHANGES.md")).toMatch(/## 0002 — tasks\n[\s\S]*## 0001 — foundation and notes/);
    expect(JSON.parse(await read(root, "praxis.architecture.json")).features).toEqual(["notes", "tasks"]);
    await generatedIsCurrent(root);
    const check = await runArchitectureCheck(root);
    expect(check.findings.filter((finding) => finding.severity === "error")).toEqual([]);
  });

  it("refuses a second run, and a ref to a table that does not exist, writing nothing", async () => {
    const root = await convexProject();
    await generateResource("tasks", { cwd: root });
    const before = await snapshot(root);
    await expect(generateResource("tasks", { cwd: root })).rejects.toMatchObject({ code: "conflict" });
    await expect(generateResource("items", { cwd: root, fields: "listId:ref(lists)" })).rejects.toThrow(/no table lists/);
    expect(await snapshot(root)).toEqual(before);
  });

  it("builds a fixture for a required ref, and refuses one it cannot build", async () => {
    const root = await convexProject();
    await generateResource("projects", { cwd: root, fields: "name:string" });
    await generateResource("tasks", { cwd: root, fields: "title:string,projectId:ref(projects)" });
    const test = await read(root, "convex/tasks/handler.test.ts");
    expect(test).toContain('projectId: await t.run(async (ctx) => await ctx.db.insert("projects", { name: "fixture", updatedAt: Date.now(), ownerId: ALICE_ID })),');
    expect(await read(root, "convex/tasks/handler.ts")).toContain('ownsDocument(ctx, user, "projects", input.projectId)');
    // notes has a field the generator cannot fill (review: reviewStatus), so a required ref to it is refused.
    await expect(generateResource("comments", { cwd: root, fields: "noteId:ref(notes)" })).rejects.toThrow(/Make the reference optional/);
    await generateResource("comments", { cwd: root, fields: "noteId:ref(notes)?" });
  });

  it("lists the files with --dry-run and writes nothing", async () => {
    const root = await convexProject();
    const before = await snapshot(root);
    const result = await generateResource("tasks", { cwd: root, dryRun: true });
    expect(result.status).toBe("dry-run");
    expect(result.notes[0]).toContain("title:string");
    expect(await snapshot(root)).toEqual(before);
  });
});

describe("add function and add internal on Convex", () => {
  it("writes a user mutation, query and action with marker, validators and requireUser first", async () => {
    const root = await convexProject();
    const mutation = await generateFunction("notes", "archive", { cwd: root, auth: "user" });
    expect(mutation.summary.functions).toEqual(["notes/mutations:archive"]);
    expect(await read(root, "convex/notes/mutations.ts")).toContain("// @praxis:auth user\nexport const archive = mutation({\n  args: { label: v.string() },");
    await generateFunction("notes", "search", { cwd: root, auth: "user", kind: "query" });
    await generateFunction("notes", "ping", { cwd: root, auth: "user", kind: "action" });
    expect(await read(root, "convex/notes/handler.ts")).toMatch(/export async function searchNotes\(\n {2}_ctx: QueryCtx,/);
    expect(await read(root, "convex/notes/handler.test.ts")).toContain('describe("notes.actions.ping"');
    await generatedIsCurrent(root);
    await expect(generateFunction("notes", "archive", { cwd: root, auth: "user" })).rejects.toMatchObject({ code: "conflict" });
  });

  it("writes webhook, public and operator HTTP routes that verify their caller first, and declares their secrets", async () => {
    const root = await convexProject();
    const webhook = await generateFunction("notes", "delivered", { cwd: root, auth: "webhook" });
    expect(webhook.summary.routes).toEqual(["POST /webhooks/notes/delivered"]);
    const http = await read(root, "convex/http.ts");
    expect(http).toMatch(/\/\/ @praxis:auth webhook\nhttp\.route\(\{\n {2}path: "\/webhooks\/notes\/delivered",[\s\S]*?verifyWebhookSecret\(request, requireEnv\("NOTES_DELIVERED_WEBHOOK_SECRET"\)\)/);
    expect(await read(root, "convex/convex.config.ts")).toContain("    NOTES_DELIVERED_WEBHOOK_SECRET: v.optional(v.string()),\n    // @praxis:env");
    expect(await read(root, ".env.example")).toContain("NOTES_DELIVERED_WEBHOOK_SECRET=");
    expect(await read(root, "convex/_generated/server.d.ts")).toContain("  readonly NOTES_DELIVERED_WEBHOOK_SECRET: string | undefined;");
    await generateFunction("notes", "signup", { cwd: root, auth: "public" });
    await generateFunction("notes", "backfill", { cwd: root, auth: "operator" });
    expect(await read(root, "convex/http.ts")).toContain("// @praxis:auth public anonymous callers: rate-limited per hashed IP");
    expect(await read(root, "convex/http.ts")).toContain('await requireOperator(request, requireEnv("OPERATOR_SECRET"));');
    await generatedIsCurrent(root);
    const check = await runArchitectureCheck(root);
    expect(check.findings.filter((finding) => finding.severity === "error")).toEqual([]);
  });

  it("adds every import its test uses, in the style of a file that was there before", async () => {
    const root = await convexProject();
    const file = path.join(root, "convex/notes/handler.test.ts");
    await writeFile(file, "import { expect, it } from 'vitest'\nimport { signedIn } from '../../tests/helpers'\n\nit('works', async () => expect(await signedIn()).toBeTruthy())\n");
    await generateFunction("notes", "archive", { cwd: root, auth: "user" });
    await generateInternal("notes", "recount", { cwd: root });
    const imports = (await read(root, "convex/notes/handler.test.ts")).split("\n").filter((line) => line.startsWith("import "));
    expect(imports.sort()).toEqual([
      'import schema from "../schema";',
      'import { api, internal } from "../_generated/api";',
      'import { convexTest } from "convex-test";',
      "import { describe, expect, it } from 'vitest'",
      'import { modules } from "../test.setup";',
      'import { recount } from "./internal";',
      "import { signedIn } from '../../tests/helpers'",
    ].sort());
    // convex-test's own way to list the modules, in the test file itself.
    await writeFile(file, 'import { expect, it } from "vitest";\n\nconst modules = import.meta.glob("../**/*.*s");\n\nit("works", () => expect(modules).toBeTruthy());\n');
    await generateFunction("notes", "restore", { cwd: root, auth: "user" });
    expect(await read(root, "convex/notes/handler.test.ts")).not.toContain("test.setup");
  });

  it("refuses a kind that does not fit the auth mode, a missing --auth and an unknown feature", async () => {
    const root = await convexProject();
    await expect(generateFunction("notes", "x", { cwd: root })).rejects.toThrow(/needs --auth/);
    await expect(generateFunction("notes", "x", { cwd: root, auth: "public", kind: "mutation" })).rejects.toThrow(/HTTP routes \(--kind http\)/);
    await expect(generateFunction("notes", "x", { cwd: root, auth: "user", kind: "http" })).rejects.toThrow(/Use --kind query, mutation or action/);
    await expect(generateFunction("orders", "x", { cwd: root, auth: "user" })).rejects.toThrow(/no feature orders/);
  });

  it("writes an internal mutation and a test that clients cannot reach it", async () => {
    const root = await convexProject();
    const result = await generateInternal("notes", "recount", { cwd: root });
    expect(result.summary.functions).toEqual(["notes/internal:recount"]);
    expect(await read(root, "convex/notes/internal.ts")).toContain("export const recount = internalMutation({");
    expect(await read(root, "convex/notes/handler.test.ts")).toContain("is internal: no client can call it");
    await generatedIsCurrent(root);
  });
});

describe("add migration and add job on Convex", () => {
  it("writes a CHANGES.md entry and a dry-run migration function in convex/migrations", async () => {
    const root = await convexProject();
    const first = await generateMigration("add_status", { cwd: root });
    expect(first.summary).toMatchObject({ migration: "convex/CHANGES.md#0002", functions: ["migrations/internal:addStatus"] });
    await generateMigration("backfill_titles", { cwd: root });
    expect(await read(root, "convex/CHANGES.md")).toMatch(/## 0003 — backfill titles[\s\S]*## 0002 — add status/);
    expect(await read(root, "convex/migrations/internal.ts")).toContain("dryRun: args.dryRun ?? true");
    expect(JSON.parse(await read(root, "praxis.architecture.json")).features).toEqual(["migrations", "notes"]);
    await expect(generateMigration("add_status", { cwd: root })).rejects.toMatchObject({ code: "conflict" });
    await generatedIsCurrent(root);
  });

  it("needs scheduled-jobs for a cron and background-jobs without one, and refuses minute 0", async () => {
    const plain = await convexProject();
    await expect(generateJob("notes", "cleanup", { cwd: plain, schedule: "17 3 * * *" })).rejects.toMatchObject({ code: "capability_missing" });
    const scheduled = await convexProject(["scheduled-jobs"]);
    await expect(generateJob("notes", "cleanup", { cwd: scheduled, schedule: "0 3 * * *" })).rejects.toThrow(/no-top-of-hour-crons/);
    const result = await generateJob("notes", "cleanup", { cwd: scheduled, schedule: "17 3 * * *" });
    expect(result.summary).toMatchObject({ job: "notes.cleanup", functions: ["notes/internal:cleanup"] });
    expect(await read(scheduled, "convex/crons.ts")).toContain('crons.cron("notes.cleanup", "17 3 * * *", internal.notes.internal.cleanup, {});\n\n// @praxis:crons');
    const background = await generateJob("notes", "digest", { cwd: scheduled });
    expect(background.summary.job).toBe("notes.digest");
    expect(await read(scheduled, "convex/notes/handler.ts")).toContain("await ctx.scheduler.runAfter(delayMs, internal.notes.internal.digest, {});");
    await generatedIsCurrent(scheduled);
  });
});

describe("the agent files name only generators that run", () => {
  it("list resource, function, internal and migration, and job only with a jobs capability, each accepted by the CLI", async () => {
    for (const [capabilities, expected] of [
      [[], ["resource", "function", "internal", "migration"]],
      [["background-jobs"], ["resource", "function", "internal", "job", "migration"]],
    ] as const) {
      const root = await convexProject([...capabilities]);
      const record = JSON.parse(await read(root, "praxis.architecture.json")) as { generators: string[] };
      expect(record.generators).toEqual(expected);
      const agents = await read(root, "AGENTS.md");
      for (const generator of ["resource", "function", "internal", "job", "migration", "endpoint", "rpc"]) {
        expect(agents.includes(`add ${generator} `), `${generator} with ${capabilities.join(",") || "no capabilities"}`).toBe((expected as readonly string[]).includes(generator));
      }
      // Every generator the record names runs on this project (a dry run).
      await expect(generateMigration("check_generators", { cwd: root, dryRun: true })).resolves.toMatchObject({ status: "dry-run" });
      await expect(generateInternal("notes", "probe", { cwd: root, dryRun: true })).resolves.toMatchObject({ status: "dry-run" });
      await expect(generateFunction("notes", "probe", { cwd: root, auth: "user", dryRun: true })).resolves.toMatchObject({ status: "dry-run" });
      if ((expected as readonly string[]).includes("job")) {
        await expect(generateJob("notes", "probe", { cwd: root, dryRun: true })).resolves.toMatchObject({ status: "dry-run" });
      }
    }
  });
});

describe("the generators keep to their stack", () => {
  it("refuses add endpoint on Convex and add function on Express, naming the one to use", async () => {
    const root = await convexProject();
    await expect(generateEndpoint("notes", "GET", "/notes/x", { cwd: root })).rejects.toThrow(/praxiflow add function <feature> <name>/);
    const express = await generate(validateConfig({
      schemaVersion: 4,
      name: "api",
      shape: "backend",
      packageManager: "npm",
      backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
    }));
    const error = await generateFunction("orders", "x", { cwd: express, auth: "user" }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GeneratorError);
    expect((error as GeneratorError).message).toMatch(/add endpoint/);
    expect(existsSync(path.join(express, "convex"))).toBe(false);
  });
});
