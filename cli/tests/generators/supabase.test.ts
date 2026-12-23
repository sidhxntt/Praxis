import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { generateProject } from "../../src/generator/generate";
import { runArchitectureCheck } from "../../src/lifecycle/architecture";
import {
  generateEndpoint,
  GeneratorError,
  GeneratorPostError,
  generateJob,
  generateMigration,
  generateResource,
  generateSupabaseFunction,
  generateSupabaseRpc,
  type SupabaseTools,
} from "../../src/generators";
import { runGeneratorCommand } from "../../src/generators/cli";
import { cleanupScratch, NOW, scratch, snapshot, VERSION } from "./helpers";

afterAll(cleanupScratch);

/** A Supabase backend as this build generates it (no install, no git). */
async function supabaseProject(capabilities: string[] = [], provider = "platform"): Promise<string> {
  return generateProject(
    {
      schemaVersion: 4,
      name: "notes",
      shape: "backend",
      packageManager: "npm",
      installDependencies: false,
      initializeGit: false,
      backend: { architecture: "serverless", platform: "supabase", auth: { provider }, capabilities: { requested: capabilities } },
    } as never,
    { cwd: await scratch(), praxisVersion: VERSION },
  );
}

/** Stands in for supabase gen types: a types file naming every public table and function the migrations create. */
function stubTypes(): SupabaseTools & { runs: number } {
  const tools = {
    runs: 0,
    async generateTypes(root: string) {
      tools.runs += 1;
      const migrations = path.join(root, "supabase", "migrations");
      const { readdir } = await import("node:fs/promises");
      const sql = (await Promise.all((await readdir(migrations)).filter((file) => file.endsWith(".sql")).map((file) => readFile(path.join(migrations, file), "utf8")))).join("\n");
      const tables = [...sql.matchAll(/create table public\.([a-z_]+)/g)].map((match) => match[1]);
      return `export type Database = {\n  public: {\n    Tables: {\n${tables.map((table) => `      ${table}: {\n        Row: {}\n      }`).join("\n")}\n    }\n  }\n}\n`;
    },
  };
  return tools;
}

const read = (root: string, file: string) => readFile(path.join(root, file), "utf8");

async function refusal(promise: Promise<unknown>): Promise<GeneratorError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GeneratorError) return error;
    throw error;
  }
  throw new Error("expected a refusal");
}

describe("add resource on Supabase", () => {
  it("writes the migration with RLS, owner policies, grants and the trigger, the pgTAP suite and the types", async () => {
    const project = await supabaseProject();
    const types = stubTypes();
    const result = await generateResource("notes", { cwd: project, now: NOW, fields: "title:string,body:text?,pinned:boolean", supabase: types } as never);
    expect(result.changes.map((change) => [change.path, change.action])).toEqual([
      ["supabase/migrations/20261222000000_create_notes.sql", "create"],
      ["supabase/tests/01_notes_test.sql", "create"],
      ["types/database.ts", "update"],
    ]);
    expect(result.summary).toMatchObject({ model: "public.notes", migration: "supabase/migrations/20261222000000_create_notes.sql", routes: [] });
    expect(types.runs).toBe(1);
    const sql = await read(project, "supabase/migrations/20261222000000_create_notes.sql");
    expect(sql).toMatch(/^-- Migration: 20261222000000_create_notes\n--\n-- What: /);
    expect(sql).toContain("-- Reversible: yes");
    expect(sql).toContain("owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade");
    expect(sql).toContain("title text not null constraint notes_title_length check (char_length(title) between 1 and 255)");
    expect(sql).toContain("body text constraint notes_body_length check (char_length(body) <= 10000)");
    expect(sql).toContain("alter table public.notes enable row level security;");
    expect(sql).toContain("revoke all on table public.notes from public, anon, authenticated;");
    expect(sql).toContain("grant select, insert, update, delete on table public.notes to authenticated;");
    expect(sql.match(/using \(\(select auth\.uid\(\)\) = owner_id\)/g)).toHaveLength(3);
    expect(sql).toContain("execute function private.set_updated_at();");
    const test = await read(project, "supabase/tests/01_notes_test.sql");
    expect(test).toMatch(/^-- 01_notes_test\.sql/);
    expect(test).toContain("begin;");
    expect(test.trimEnd().endsWith("rollback;")).toBe(true);
    expect(test).toContain("select plan(18);");
    expect(test.match(/^select /gm)?.length).toBe(18 + 2);
    expect(test).toContain("set local request.jwt.claims to '{\"sub\":\"22222222-2222-4222-8222-222222222222\",\"role\":\"authenticated\"}';");
    // The architecture check passes on what it wrote.
    const check = await runArchitectureCheck(project);
    expect(check.findings.filter((finding) => finding.severity === "error")).toEqual([]);
  });

  it("resolves refs to generated tables and to auth.users, with fixtures for the parents", async () => {
    const project = await supabaseProject();
    const types = stubTypes();
    await generateResource("notes", { cwd: project, now: NOW, fields: "title:string", supabase: types } as never);
    const result = await generateResource("comments", { cwd: project, now: NOW, fields: "body:text,noteId:ref(notes),authorId:ref(users)?", supabase: types } as never);
    expect(result.summary.migration).toBe("supabase/migrations/20261222000001_create_comments.sql");
    const sql = await read(project, "supabase/migrations/20261222000001_create_comments.sql");
    expect(sql).toContain("note_id uuid not null references public.notes (id) on delete restrict");
    expect(sql).toContain("author_id uuid references auth.users (id) on delete cascade");
    expect(sql).toContain("create index comments_note_id_idx on public.comments (note_id);");
    const test = await read(project, "supabase/tests/02_comments_test.sql");
    expect(test).toContain("create function pg_temp.praxis_fixture(p_table regclass, p_owner uuid)");
    expect(test).toContain("perform set_config('praxis.fixture_note_id', pg_temp.praxis_fixture('public.notes', '11111111-1111-4111-8111-111111111111')::text, true);");
    const missing = await refusal(generateResource("likes", { cwd: project, now: NOW, fields: "postId:ref(posts)", supabase: types } as never));
    expect(missing.code).toBe("usage");
    expect(missing.message).toContain("no migration in supabase/migrations creates public.posts (tables: comments, notes)");
  });

  it("refuses a second run, and writes nothing with --dry-run", async () => {
    const project = await supabaseProject();
    const types = stubTypes();
    const before = await snapshot(project);
    const dry = await generateResource("notes", { cwd: project, now: NOW, dryRun: true, supabase: types } as never);
    expect(dry.status).toBe("dry-run");
    expect(dry.notes.join(" ")).toContain("--dry-run starts no database");
    expect(await snapshot(project)).toEqual(before);
    expect(types.runs).toBe(0);
    await generateResource("notes", { cwd: project, now: NOW, supabase: types } as never);
    const again = await refusal(generateResource("notes", { cwd: project, now: NOW, supabase: types } as never));
    expect([again.code, again.exitCode]).toEqual(["conflict", 4]);
  });

  it("keeps the files and exits 5 when the types cannot be regenerated", async () => {
    const project = await supabaseProject();
    const failing: SupabaseTools = { generateTypes: () => Promise.reject(new Error("Cannot connect to the Docker daemon")) };
    let caught: unknown;
    try {
      await generateResource("notes", { cwd: project, now: NOW, supabase: failing } as never);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GeneratorPostError);
    const post = caught as GeneratorPostError;
    expect([post.code, post.exitCode]).toEqual(["setup_failed", 5]);
    expect(post.message).toContain("regenerating types/database.ts failed: Cannot connect to the Docker daemon");
    expect(post.message).toContain("npm run types");
    expect(existsSync(path.join(project, "supabase/migrations/20261222000000_create_notes.sql"))).toBe(true);
  });
});

describe("add function on Supabase", () => {
  it.each([
    ["user", "true", null],
    ["webhook", "false", "ORDERS_HOOKED_SECRET"],
    ["hook", "false", "ORDERS_HOOKED_HOOK_SECRET"],
    ["public", "false", null],
    ["operator", "false", null],
  ])("--auth %s writes the four files, the config.toml block (verify_jwt = %s) and the env names", async (mode, verifyJwt, secret) => {
    const project = await supabaseProject();
    const result = await generateSupabaseFunction("orders_hooked", { cwd: project, now: NOW, auth: mode });
    const paths = result.changes.map((change) => change.path);
    for (const file of ["index.ts", "handler.ts", "handler_test.ts", "deno.json"]) expect(paths).toContain(`supabase/functions/orders_hooked/${file}`);
    expect(paths).toEqual(expect.arrayContaining(["supabase/config.toml", "praxis.architecture.json", "AGENTS.md"]));
    expect(result.summary.routes).toEqual(["POST /functions/v1/orders_hooked"]);
    const config = await read(project, "supabase/config.toml");
    const block = config.slice(config.indexOf("[functions.orders_hooked]"));
    expect(block).toContain(`verify_jwt = ${verifyJwt}`);
    expect(block.indexOf("# @praxis:functions")).toBeGreaterThan(0);
    const env = await read(project, "supabase/.env.example");
    if (secret) expect(env).toContain(`\n${secret}=\n`);
    const record = JSON.parse(await read(project, "praxis.architecture.json"));
    expect(record.features).toContain("orders_hooked");
    const index = await read(project, "supabase/functions/orders_hooked/index.ts");
    if (mode === "public") {
      expect(index).toMatch(/^\/\/ @praxis:public \S/);
      expect(paths).toContain("supabase/functions/_shared/operational_policy.json");
      const policy = JSON.parse(await read(project, "supabase/functions/_shared/operational_policy.json"));
      expect(policy.rateLimits.orders_hooked).toEqual({ windowSeconds: 60, limit: 60 });
      const migration = await read(project, result.summary.migration!);
      expect(migration).toContain(`$policy$${JSON.stringify(policy, null, 2)}$policy$`);
    }
    // doctor --architecture: verify_jwt = false is justified, the feature has its entry and test.
    const check = await runArchitectureCheck(project);
    expect(check.findings.filter((finding) => finding.severity === "error")).toEqual([]);
  });

  it("refuses an unknown or missing --auth, a hyphenated name and a second run", async () => {
    const project = await supabaseProject();
    expect((await refusal(generateSupabaseFunction("orders", { cwd: project }))).message).toContain("needs --auth user|webhook|hook|public|operator");
    expect((await refusal(generateSupabaseFunction("orders", { cwd: project, auth: "admin" }))).code).toBe("usage");
    expect((await refusal(generateSupabaseFunction("send-email", { cwd: project, auth: "user" }))).message).toContain('Did you mean "send_email"?');
    await generateSupabaseFunction("orders", { cwd: project, auth: "user" });
    expect((await refusal(generateSupabaseFunction("orders", { cwd: project, auth: "user" }))).code).toBe("conflict");
  });
});

describe("add rpc, migration and job on Supabase", () => {
  it("add rpc writes a security definer function with the revoke/grant pair and its privilege test", async () => {
    const project = await supabaseProject();
    const types = stubTypes();
    const result = await generateSupabaseRpc("close_note", { cwd: project, now: NOW, role: "authenticated", supabase: types } as never);
    const sql = await read(project, result.summary.migration!);
    expect(sql).toContain("security definer\nset search_path = ''");
    expect(sql).toContain("revoke all on function public.close_note() from public, anon, authenticated, service_role;");
    expect(sql).toContain("grant execute on function public.close_note() to authenticated;");
    expect(sql).toContain("v_caller uuid := (select auth.uid());");
    const test = await read(project, "supabase/tests/01_rpc_close_note_test.sql");
    expect(test).toContain("has_function_privilege('anon', 'public.close_note()', 'execute')");
    const service = await generateSupabaseRpc("recompute", { cwd: project, now: NOW, role: "service_role", supabase: types } as never);
    expect(await read(project, service.summary.migration!)).toContain("grant execute on function public.recompute() to service_role;");
    expect((await refusal(generateSupabaseRpc("other", { cwd: project, role: "anon" }))).code).toBe("usage");
    expect((await refusal(generateSupabaseRpc("close_note", { cwd: project, role: "authenticated", supabase: types } as never))).code).toBe("conflict");
  });

  it("add migration writes the header doctor checks; add endpoint points to add function", async () => {
    const project = await supabaseProject();
    const result = await generateMigration("add_note_status", { cwd: project, now: NOW });
    expect(result.summary.migration).toBe("supabase/migrations/20261222000000_add_note_status.sql");
    const sql = await read(project, result.summary.migration!);
    expect(sql).toMatch(/-- What: /);
    expect(sql).toMatch(/-- Why: /);
    expect(sql).toMatch(/-- Reversible: /);
    const check = await runArchitectureCheck(project);
    expect(check.findings.filter((finding) => finding.rule === "supabase-migration-header")).toEqual([]);
    const endpoint = await refusal(generateEndpoint("notes", "POST", "/notes/{id}/pin", { cwd: project }));
    expect([endpoint.code, endpoint.message]).toEqual(["not_available", expect.stringContaining("praxiflow add function <name> --auth")]);
  });

  it("add job needs scheduled-jobs", async () => {
    const plain = await supabaseProject();
    const refused = await refusal(generateJob("", "purge_old", { cwd: plain, schedule: "0 3 * * *" }));
    expect([refused.code, refused.exitCode]).toEqual(["capability_missing", 2]);
  });

  it("add job writes the pg_cron schedule and its function", async () => {
    const project = await supabaseProject(["scheduled-jobs"]);
    const result = await generateJob("", "purge_old", { cwd: project, now: NOW, schedule: "0 3 * * *", supabase: stubTypes() } as never);
    expect(result.summary.job).toBe("purge-old");
    const sql = await read(project, result.summary.migration!);
    expect(sql).toContain("select cron.schedule('purge-old', '0 3 * * *', $$select public.job_purge_old()$$);");
    expect(sql).toContain("grant execute on function public.job_purge_old() to service_role;");
  });
});

describe("praxiflow add on a Supabase project", () => {
  it("uses the Supabase arguments and flags, and refuses Express-only ones", async () => {
    const project = await supabaseProject();
    const out: string[] = [];
    const errors: string[] = [];
    const io = { write: (text: string) => out.push(text), writeError: (text: string) => errors.push(text), cwd: project };
    expect(await runGeneratorCommand("function", ["orders"], { "--auth": "webhook", "--json": true }, io)).toBe(0);
    expect(JSON.parse(out.pop()!)).toMatchObject({ ok: true, generator: "function", module: "orders" });
    expect(await runGeneratorCommand("endpoint", ["orders", "POST", "/x"], {}, io)).toBe(2);
    expect(errors.pop()).toContain("an endpoint is an Edge Function");
    expect(await runGeneratorCommand("rpc", ["x"], { "--auth": "user" }, io)).toBe(2);
    expect(errors.pop()).toContain("does not take --auth");
  });

  it("refuses add function and add rpc on Express", async () => {
    const out: string[] = [];
    const errors: string[] = [];
    const express = await generateProject(
      { schemaVersion: 4, name: "api", shape: "backend", packageManager: "npm", installDependencies: false, initializeGit: false, backend: { architecture: "server", stack: "express", auth: { provider: "none" } } } as never,
      { cwd: await scratch(), praxisVersion: VERSION },
    );
    expect(await runGeneratorCommand("rpc", ["x"], { "--role": "authenticated" }, { write: (text) => out.push(text), writeError: (text) => errors.push(text), cwd: express })).toBe(2);
    expect(errors.pop()).toContain("writes Supabase code");
    // add function is Convex's and Supabase's; on Express it names add endpoint instead.
    expect(await runGeneratorCommand("function", ["notes", "x"], { "--auth": "user" }, { write: (text) => out.push(text), writeError: (text) => errors.push(text), cwd: express })).toBe(2);
    expect(errors.pop()).toContain("does not apply to an Express project");
  });
});

describe("generators on a Supabase project with Clerk", () => {
  it("key rows and callers to the Clerk user id (auth.jwt() ->> 'sub'), and refuse what Clerk cannot do here", async () => {
    const project = await supabaseProject([], "clerk");
    const types = stubTypes();
    const resource = await generateResource("notes", { cwd: project, now: NOW, fields: "title:string", supabase: types } as never);
    const sql = await read(project, resource.summary.migration!);
    expect(sql).toContain("owner_id text not null default (auth.jwt() ->> 'sub')");
    expect(sql).not.toContain("auth.uid()");
    expect(sql.match(/\(select auth\.jwt\(\) ->> 'sub'\) = owner_id/g)).toHaveLength(5);
    const test = await read(project, "supabase/tests/01_notes_test.sql");
    expect(test).toContain('"sub":"user_praxis_owner"');
    expect(test).not.toContain("insert into auth.users");
    const rpc = await generateSupabaseRpc("close_note", { cwd: project, now: NOW, role: "authenticated", supabase: types } as never);
    expect(await read(project, rpc.summary.migration!)).toContain("v_caller text := (select auth.jwt() ->> 'sub');");
    expect((await refusal(generateSupabaseFunction("me", { cwd: project, auth: "user" }))).code).toBe("not_available");
    expect((await refusal(generateResource("likes", { cwd: project, fields: "userId:ref(users)", supabase: types } as never))).message).toContain("not in auth.users");
  });

  it("audit generated tables when compliance-audit is selected", async () => {
    const project = await supabaseProject(["compliance-audit"]);
    const resource = await generateResource("notes", { cwd: project, now: NOW, supabase: stubTypes() } as never);
    expect(await read(project, resource.summary.migration!)).toContain("select private.enable_audit('public.notes');");
  });
});
