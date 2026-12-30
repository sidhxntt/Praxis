import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readState } from "../../../../src/adopt/stages";
import { composeServed } from "../../../../src/adopt/foundation";
import { anchorFindings, changedScripts, inspectConvex, movedLogic } from "../../../../src/adopt/stacks/convex/checks";
import { forAdoption } from "../../../../src/adopt/stacks/convex/foundation";
import { CONVEX, repositoryFiles } from "../../../../src/adopt/stacks/convex/index";
import type { ConvexState } from "../../../../src/adopt/stacks/convex/state";
import { asConfigV4 } from "../../../../src/config/resolver";
import { validateConfig } from "../../../../src/config/schema";
import { generateFunction, generateInternal } from "../../../../src/generators/function";
import { generateResource } from "../../../../src/generators/resource";
import { convexModulePaths, expectedConvexGenerated } from "../../../../src/generators/convex/codegen";
import { architectureFindings, runDoctor } from "../../../../src/lifecycle/doctor";
import { loadVerifyProject } from "../../../../src/verify/project";
import { parseYaml } from "../../../../src/lifecycle/client/yaml";
import { runStatus } from "../../../../src/lifecycle/status";
import { runSync } from "../../../../src/lifecycle/sync";
import { runUpgrade } from "../../../../src/lifecycle/upgrade";
import { cleanupScratch, commit, fromOlderPraxis, git, read, write } from "../../helpers";
import { adoptedByHand, recordedState, TO_READ, toolshed } from "./handAdopted";

/*
 * Stages 2 to 4 without installing anything: what Praxis would add, the checks
 * that only read, and the fixture adopted by hand, which must be a Praxis
 * project to every command. e2e.test.ts runs all of it for real.
 */

afterAll(cleanupScratch);

const rules = (findings: ReadonlyArray<{ rule: string }>) => findings.map((item) => item.rule);
const serious = async (root: string) => (await architectureFindings(root)).filter((item) => item.severity !== "info");

describe("what Praxis adds", () => {
  it("has nothing of the example feature, and no variable a deployment must have", async () => {
    const root = await toolshed();
    const { state, plan } = await recordedState(root);
    const text = [...plan.tree].filter(([file]) => /^(convex|scripts|tests)\/|^(\.env\.example|vitest\.config\.mts)$/.test(file) && file !== "tests/architecture-rules.test.ts" && !file.startsWith("convex/_generated/")).map(([file, { contents }]) => `${file}\n${contents}`).join("\n");
    expect(text).not.toMatch(/\bnotes\b(?!\.)|WEBHOOK_SECRET\b(?!_)|AUTH_ISSUER_URL.*:|REVIEW_/);
    expect(plan.tree.get("convex/convex.config.ts")!.contents.toString()).not.toMatch(/: v\.(?!optional)/);
    expect(plan.schema).toMatch(/^ {2}\/\/ ── Foundation tables[\s\S]*rateLimits: defineTable[\s\S]*idempotencyKeys: defineTable[\s\S]*@praxis:tables$/);
    // The tests hold only new functions to the rules for new functions.
    const foundation = plan.tree.get("tests/foundation.test.ts")!.contents.toString();
    expect(foundation).toContain('  "tools.ts:catalogue",\n');
    expect(foundation).not.toContain("GET /status");
    // Nor to one kind of quotes.
    expect(foundation).toContain("const owners = handlers.filter((file) => names(read(file), table));");
    expect(foundation).not.toContain('includes(`"${table}"`)');
    // Its CI pushes with the test values, and quotes them.
    const { state: odd } = { state: { ...state, environment: { A: "it's", NEXT_PUBLIC_URL: "x", B: "" } } };
    const check = forAdoption(await composeServed(validateConfig(state.config), state), odd).get("scripts/local-backend-check.sh")!.contents.toString();
    expect(check).toContain(`"$CONVEX" env set A 'it'\\''s' <`);
    expect(check).not.toMatch(/env set (B|NEXT)/);
  });

  it("notices when the template no longer has what it changes", async () => {
    const root = await toolshed();
    const { state } = await recordedState(root);
    const template = await composeServed(validateConfig(state.config), state);
    template.set("convex/crons.ts", template.get("convex/crons.ts")!);
    template.set("convex/_shared/config.ts", { contents: Buffer.from("// rewritten\n"), executable: false });
    expect(() => forAdoption(template, state)).toThrow(/^The Convex template's convex\/_shared\/config\.ts no longer has this once/);
  });

  it("fits a workflow and Dependabot to the folder, without a deploy", async () => {
    const root = await toolshed({}, { folder: "backend" });
    const { state } = await recordedState(root);
    const files = repositoryFiles(await composeServed(validateConfig(state.config), state), "backend", "trunk");
    const [[name, workflow], [, dependabot]] = [...files].map(([file, { contents }]) => [file, contents.toString()]);
    expect(name).toBe("for-the-repository-root/.github/workflows/backend.yml");
    const parsed = parseYaml(workflow) as Record<string, any>;
    expect(Object.keys(parsed.jobs)).toEqual(["check", "convex"]);
    expect(parsed).toMatchObject({ name: "backend", on: { push: { branches: ["trunk"], paths: ["backend/**", ".github/workflows/backend.yml"] } }, defaults: { run: { "working-directory": "backend" } } });
    expect(workflow).not.toMatch(/gitleaks|CONVEX_DEPLOY_KEY/i);
    expect(dependabot).toContain("directory: /backend");
  });
});

describe("the checks that only read", () => {
  it("stage 2: ask for the tables and the variables the new files need", async () => {
    const root = await toolshed();
    const { state, plan } = await recordedState(root);
    await write(root, Object.fromEntries([...plan.files].map(([file, { contents }]) => [file, contents.toString()])));
    const added = { ...state, foundation: [...plan.files.keys()] };
    const [missing] = await inspectConvex(root, added, plan);
    expect(missing).toMatchObject({ rule: "adopt/schema", file: "convex/schema.ts", fix: expect.stringContaining("rateLimits: defineTable({") });
    await write(root, { "convex/schema.ts": (await read(root, "convex/schema.ts")).replace("\n});\n", `\n${plan.schema}\n});\n`), "convex/convex.config.ts": 'import { defineApp } from "convex/server";\nexport default defineApp();\n' });
    expect((await inspectConvex(root, added, plan)).map((item) => [item.rule, item.fix.includes("RATE_LIMIT_SECRET: v.optional")])).toEqual([["adopt/variables", true]]);
    await write(root, { "convex/convex.config.ts": plan.files.get("convex/convex.config.ts")!.contents.toString() });
    expect(await inspectConvex(root, added, plan)).toEqual([]);
  });

  it("stages 2 to 4: the scripts a host may run and the variables stay", async () => {
    const root = await toolshed();
    const { state, plan } = await recordedState(root);
    const json = JSON.parse(await read(root, "package.json"));
    Object.assign(json.scripts, { start: "node web/new.mjs", dev: "convex dev --tail-logs disable", lint: "eslint convex tests" });
    delete json.scripts.release;
    await write(root, { "package.json": JSON.stringify(json) });
    const findings = await inspectConvex(root, { ...state, environment: { ...state.environment, NEW_KEY: "x" } }, plan);
    expect(findings.map((item) => item.message)).toEqual([
      expect.stringMatching(/^The script "start" ran "node web\/server\.mjs" and runs "node web\/new\.mjs"/),
      expect.stringMatching(/^The script "release" ran .* and is gone/),
      expect.stringMatching(/^The backend now needs NEW_KEY/),
    ]);
    expect(rules(findings)).toEqual(Array(3).fill("adopt/start-changed"));
    // The others are for the person to read.
    const startCommit = git(root, "rev-parse", "HEAD").trim();
    expect(await changedScripts(root, { startCommit })).toEqual([{ name: "dev", before: "convex dev", after: "convex dev --tail-logs disable" }]);
  });

  it("every stage: no command that works on a deployment is run", async () => {
    const root = await toolshed();
    const { state, plan } = await recordedState(root, "behaviour");
    const json = JSON.parse(await read(root, "package.json"));
    Object.assign(json.scripts, { build: "convex deploy --cmd 'node web/build.mjs'", ship: "pnpm build", postinstall: "convex codegen" });
    await write(root, { "package.json": JSON.stringify(json) });
    const findings = await inspectConvex(root, { ...state, app: { build: "npm run ship", test: "npx vitest run convex tests" } }, plan);
    expect(findings).toMatchObject([
      { rule: "adopt/deployment-command", file: "praxis.adoption.json", message: expect.stringMatching(/^"app\.build", "npm run ship", runs "convex deploy"/) },
      { rule: "adopt/deployment-command", file: "package.json", message: expect.stringMatching(/^The script "postinstall", which an install runs, runs "convex codegen"/) },
    ]);
    await write(root, { "package.json": await read(root, "package.json").then((text) => text.replace('"convex codegen"', '"node x.mjs"')) });
    expect(await inspectConvex(root, { ...state, app: { build: "npx next build", test: null } }, plan)).toEqual([]);
  });

  it("every later stage: what a merge brought is old code too, and the record must have it", async () => {
    const root = await toolshed({ "convex/repairs.ts": 'import { mutation } from "./_generated/server";\nexport const open = mutation({ args: {}, handler: async () => null });\n' });
    const { state, plan } = await recordedState(root);
    const { "convex/repairs.ts": repairs, ...before } = state.adopted!.functions;
    expect(repairs).toEqual({ open: "mutation" });
    const merged = { ...state, foundation: [], merged: ["function repairs:open", "function gone:away", "table repairs", "route GET /status"], adopted: { functions: before } };
    expect(await inspectConvex(root, merged, plan)).toMatchObject([{ rule: "adopt/merged-adopted", file: "praxis.adoption.json", fix: 'Add to "functions" under "adopted": {"convex/repairs.ts":{"open":"mutation"}}, and "repairs.ts:open" to ADOPTED in tests/foundation.test.ts when that file is there.' }]);
    expect(await inspectConvex(root, { ...merged, adopted: state.adopted }, plan)).toEqual([]);
  });

  it("stage 3: ESLint runs, and is told to accept nothing about the layers", async () => {
    const root = await toolshed({ "eslint-suppressions.json": JSON.stringify({ "convex/tools.ts": { "praxis/no-db-outside-handler": { count: 1 }, "@convex-dev/no-collect-in-query": { count: 2 } }, "convex/loans.ts": { "praxis/function-contract": { count: 1 } } }) });
    const { state, plan } = await recordedState(root, "move");
    const findings = await inspectConvex(root, { ...state, exclude: ["convex/notes/", "convex/_shared/", "eslint.config.mjs"] }, plan);
    expect([...new Set(rules(findings))]).toEqual(["adopt/exclude", "adopt/lint", "adopt/suppressed"]);
    expect(findings.at(-1)).toMatchObject({ message: "ESLint is told to accept a breach of the layers in convex/tools.ts: praxis/no-db-outside-handler." });
    const json = JSON.parse(await read(root, "package.json"));
    Object.assign(json.scripts, { lint: "biome check && npm run lint:convex", "lint:convex": "eslint convex tests" });
    await write(root, { "package.json": JSON.stringify(json), "eslint-suppressions.json": null });
    expect(await inspectConvex(root, { ...state, exclude: ["convex/notes/"] }, plan)).toEqual([]);
  });

  it("praxis.adoption.json names no deployment", async () => {
    const root = await toolshed();
    const { state } = await recordedState(root);
    const given = async (change: Partial<ConvexState>) => {
      await write(root, { "praxis.adoption.json": JSON.stringify({ ...state, ...change }) });
      return readState(root);
    };
    expect((await given({})).state).toMatchObject({ stage: "foundation" });
    await expect(given({ environment: { SITE_URL: "https://calm-otter-417.convex.site" } })).rejects.toThrow(/must not name a Convex deployment \(SITE_URL\)/);
    await expect(given({ environment: { CONVEX_DEPLOY_KEY: "x" } })).rejects.toThrow(/CONVEX_DEPLOY_KEY/);
    await expect(given({ functions: [{ path: "messages" }] })).rejects.toThrow(/functions\.0\.path: must be a function's path/);
    await expect(given({ merged: ["orders"] })).rejects.toThrow(/merged\.0: must be such as/);
  });
});

describe("the fixture, adopted by hand", () => {
  let root: string;
  let state: ConvexState;
  let reference: string;
  let records: string[];

  beforeAll(async () => {
    ({ root, state, reference, records } = await adoptedByHand());
    commit(root, "adopted");
  }, 120_000);

  it("is a Praxis project without drift to doctor, status, sync and upgrade", async () => {
    expect(state.exclude).toEqual(["convex/notes/", "vitest.config.mts", ".npmrc"]);
    expect(records.filter((file) => /\.(ts|mjs)$/.test(file))).toEqual([]);
    const doctor = await runDoctor({ cwd: root, architecture: true });
    expect(doctor.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
    expect(doctor.fingerprints).toBe("valid");
    expect(await runStatus({ cwd: root })).toMatchObject({ ok: true, architecture: { features: ["loans", "member_notes", "reports", "tools"] } });
    expect((await runSync({ cwd: root, dryRun: true })).files.filter((file) => file.action !== "unchanged")).toEqual([]);
    expect(await runUpgrade({ cwd: root, dryRun: true })).toMatchObject({ status: "up-to-date", applied: [] });
  });

  it("has the old functions at their paths in its record, with a layer for their files", async () => {
    const record = JSON.parse(await read(root, "praxis.architecture.json"));
    expect(record.adopted.functions["convex/tools.ts"]).toEqual({ catalogue: "query", mine: "memberQuery", add: "memberMutation", retire: "memberMutation", forLabel: "internalQuery" });
    expect(record.layers.find((layer: { id: string }) => layer.id === "paths").paths).toEqual(["convex/admin/reports.ts", "convex/labels.ts", "convex/loans.ts", "convex/memberNotes.ts", "convex/tools.ts"]);
    // convex/admin holds nothing but an old function, so it is no feature.
    expect(record.moduleRules.exclude).toEqual(["_generated", "_shared", "admin"]);
    expect(record.features).toEqual(["loans", "member_notes", "reports", "tools"]);
    expect(await read(root, "AGENTS.md")).toContain("| `paths` | `convex/admin/reports.ts`");
    expect(await read(root, "docs/decisions/0002-adopt-praxis.md")).toContain("take any arguments, because they declare none: `tools:catalogue`");
  });

  it("gives a note about the old functions, and holds new and changed ones to the rules", async () => {
    const notes = (await architectureFindings(root)).filter((item) => /^convex-(auth-marker|validators)$/.test(item.rule ?? ""));
    expect(notes.map((item) => `${item.severity} ${item.rule} ${item.file}:${item.line}`)).toEqual([
      "info convex-auth-marker convex/http.ts:9", "info convex-auth-marker convex/http.ts:15",
      "info convex-auth-marker convex/labels.ts:8", "info convex-validators convex/labels.ts:8",
      "info convex-validators convex/loans.ts:23", "info convex-validators convex/loans.ts:29",
      "info convex-auth-marker convex/tools.ts:8", "info convex-validators convex/tools.ts:8", "info convex-validators convex/tools.ts:27",
    ]);
    const tools = await read(root, "convex/tools.ts");
    const http = await read(root, "convex/http.ts");
    await write(root, {
      // A new function, an old one made with another builder, a new route, and the database in the wrong place.
      "convex/tools.ts": `${tools.replace("export const mine = memberQuery({", "export const mine = query({")}\nexport const count = query({\n  args: {},\n  handler: (ctx) => ctx.db.query("tools").first(),\n});\n`,
      "convex/http.ts": http.replace("// @praxis:routes", 'http.route({\n  path: "/hooks/other",\n  method: "POST",\n  handler: httpAction(async () => new Response()),\n});\n// @praxis:routes'),
      "convex/admin/reports.ts": `${await read(root, "convex/admin/reports.ts")}\nexport const first = (ctx: any) => ctx.db.query("tools").first();\n`,
      "convex/other.ts": "export const x = 1;\n",
    });
    expect((await serious(root)).map((item) => `${item.rule} ${item.file}`)).toEqual([
      "convex-db-outside-handler convex/admin/reports.ts", "convex-auth-marker convex/http.ts", "outside-layers convex/other.ts",
      "convex-auth-marker convex/tools.ts", "convex-validators convex/tools.ts",
      "convex-auth-marker convex/tools.ts", "convex-validators convex/tools.ts", "convex-db-outside-handler convex/tools.ts",
    ]);
    git(root, "checkout", "--", ".");
    await write(root, { "convex/other.ts": null });
  });

  it("takes new code from every generator", async () => {
    expect(await anchorFindings(root)).toEqual([]);
    await generateResource("wishes", { cwd: root, fields: "title:string" });
    await generateFunction("tools", "rename", { cwd: root, auth: "user", kind: "mutation" });
    await generateFunction("loans", "ping", { cwd: root, auth: "webhook" });
    await generateInternal("reports", "refresh", { cwd: root });
    expect(await serious(root)).toEqual([]);
    expect((await runDoctor({ cwd: root })).ok).toBe(true);
    // The old path and the new one are both there, once each.
    const api = await read(root, "convex/_generated/api.d.ts");
    for (const module of ['tools: typeof tools;', '"tools/mutations": typeof tools_mutations;', 'memberNotes: typeof memberNotes;']) expect(api).toContain(module);
    git(root, "reset", "--quiet", "--hard");
    git(root, "clean", "--quiet", "-fd");
  });

  it("keeps what it brought when a newer Praxis upgrades it", async () => {
    const current = await fromOlderPraxis(root, "convex/_shared/errors.ts");
    const { adopted } = JSON.parse(await read(root, "praxis.architecture.json"));
    expect((await runUpgrade({ cwd: root })).applied.map((item) => item.path)).toContain("convex/_shared/errors.ts");
    expect(await read(root, "convex/_shared/errors.ts")).toBe(current);
    expect(JSON.parse(await read(root, "praxis.architecture.json")).adopted).toEqual(adopted);
    expect(await serious(root)).toEqual([]);
    git(root, "reset", "--quiet", "--hard");
    git(root, "clean", "--quiet", "-fd");
  });

  it("keeps it when sync adds a feature", async () => {
    const before = JSON.parse(await read(root, "praxis.architecture.json"));
    await write(root, { "convex/wishes/handler.ts": "export const wish = 1;\n" });
    expect((await runSync({ cwd: root })).features).toMatchObject({ added: ["wishes"], removed: [], ignored: [] });
    const { adopted, layers, moduleRules, features } = JSON.parse(await read(root, "praxis.architecture.json"));
    expect({ adopted, layers, moduleRules }).toEqual({ adopted: before.adopted, layers: before.layers, moduleRules: before.moduleRules });
    expect(features).toEqual(["loans", "member_notes", "reports", "tools", "wishes"]);
    git(root, "reset", "--quiet", "--hard");
    git(root, "clean", "--quiet", "-fd");
  });

  it("does not take the form of a Supabase project, and says so", async () => {
    // verify reads this field on Supabase only.
    expect(loadVerifyProject(root).record).not.toHaveProperty("adopted");
    const record = JSON.parse(await read(root, "praxis.architecture.json"));
    await write(root, { "praxis.architecture.json": JSON.stringify({ ...record, adopted: { lastMigration: "20250101000000_x.sql", functions: {} } }) });
    expect(loadVerifyProject(root).record).not.toHaveProperty("adopted");
    await expect(runSync({ cwd: root })).rejects.toThrow(/this is what a Supabase project has/);
    git(root, "checkout", "--", ".");
  });

  it("has a reference without the example, with a generated feature", async () => {
    expect(existsSync(path.join(reference, "convex/notes"))).toBe(false);
    expect(readFileSync(path.join(reference, "convex/examples/queries.ts"), "utf8")).toContain("export const count = query({");
    expect(readFileSync(path.join(reference, "AGENTS.md"), "utf8")).not.toMatch(/`notes`/);
  });

  it("says what could not be generated for a feature without its files", async () => {
    await write(root, { "convex/tools/handler.test.ts": null });
    expect(await anchorFindings(root)).toMatchObject([{ rule: "adopt/generators", file: "convex/tools", message: expect.stringContaining("handler.test.ts") }]);
    // convex-test's own way to list the modules finds none of the feature's from inside its folder.
    await write(root, { "convex/tools/handler.test.ts": 'import { it } from "vitest";\n\nconst modules = import.meta.glob("../**/*.*s");\n\nit("works", () => void modules);\n' });
    expect(await anchorFindings(root)).toMatchObject([{ rule: "adopt/generators", file: "convex/tools/handler.test.ts", fix: expect.stringMatching(/^Import modules as that file does/) }]);
    git(root, "checkout", "--", ".");
  });
});

describe("the functions beside the old ones", () => {
  it("are found by their paths, and a planted change is listed", async () => {
    const root = await toolshed();
    const startCommit = git(root, "rev-parse", "HEAD").trim();
    const { plan } = await recordedState(root);
    const adopted = await adoptedByHand();
    const files = git(adopted.root, "ls-files", "--others", "--cached", "--exclude-standard").split("\n").filter((file) => /^(convex|web)\//.test(file));
    const now = Object.fromEntries(await Promise.all([...new Set(files)].filter((file) => existsSync(path.join(adopted.root, file))).map(async (file) => [file, await read(adopted.root, file)])));
    await write(root, { "convex/lib": null, "convex/loans.test.ts": null, ...now });
    commit(root, "move the code");
    const clean = await movedLogic(root, { startCommit }, plan.tree);
    // One variable is read in config.ts, as the layers ask. The rest is what this move wrote anew: a loop over ids, one read of a note where there were two.
    expect(clean.functions.flatMap((item) => item.differences.map((difference) => `${difference.before} -> ${difference.after}`)).sort()).toMatchInlineSnapshot(`
      [
        "const note = await ctx.db .query("memberNotes") .withIndex("by_member", (q) => q.eq("memberId", ctx.memberId)) .unique() -> ctx.db .query("memberNotes") .withIndex("by_member", (q) => q.eq("memberId", memberId)) .unique()",
        "const note = await ctx.db .query("memberNotes") .withIndex("by_member", (q) => q.eq("memberId", ctx.memberId)) .unique() -> null",
        "const ofTool = await ctx.db .query("loans") .withIndex("by_tool", (q) => q.eq("toolId", tool._id)) .collect() -> const ofTool = await ctx.db .query("loans") .withIndex("by_tool", (q) => q.eq("toolId", toolId)) .collect()",
        "const toolId = ctx.db.normalizeId("tools", args.toolId) -> const toolId = ctx.db.normalizeId("tools", id)",
        "const tools = await ctx.db .query("tools") .withIndex("by_owner", (q) => q.eq("ownerId", ctx.memberId)) .collect() -> null",
        "for (const tool of tools) -> for (const toolId of tools)",
        "null -> const { loans, earned } = await earningsOf(ctx, tools.map((tool) => tool._id))",
        "null -> env.HOOK_SECRET",
        "null -> return { loans, earned }",
        "request.headers.get("x-box-key") !== process.env.HOOK_SECRET -> request.headers.get("x-box-key") !== boxKey()",
      ]
    `);

    expect(clean.functions.map((item) => item.name).sort()).toEqual(TO_READ);

    const handler = await read(root, "convex/loans/handler.ts");
    await write(root, {
      "convex/loans/handler.ts": handler.replace("loan.borrowerId !== memberId", "loan.borrowerId === memberId").replace("days >= WEEK ? 0.9 : 1", "days >= WEEK ? 0.8 : 1").replace("Somebody has it already.", "Somebody else has it."),
      "convex/tools/handler.ts": (await read(root, "convex/tools/handler.ts")).replace("  if (args.dailyFee < 0) throw fail(\"BAD_INPUT\", \"A fee cannot be negative.\");\n", "").replace('withIndex("by_name")', 'withIndex("by_owner")'),
    });
    commit(root, "planted");
    const planted = await movedLogic(root, { startCommit }, plan.tree);
    const listed = planted.functions.map((item) => `${item.name}: ${item.differences.map((difference) => `${difference.before} -> ${difference.after}`).join("; ")}`).join("\n");
    expect(listed).toMatch(/loans:giveBack: .*loan\.borrowerId !== ctx\.memberId -> loan\.borrowerId === memberId/);
    expect(listed).toMatch(/0\.9 -> .*0\.8/);
    expect(listed).toContain('"Somebody has it already."');
    expect(listed).toMatch(/tools:add: .*args\.dailyFee < 0/);
    expect(listed).toContain('"by_name"');
  }, 120_000);
});

describe("what the person is told about new functions", () => {
  it("names the project's own sign-in beside Praxis's", async () => {
    const root = await toolshed();
    const { state } = await recordedState(root);
    const text = CONVEX.decision(state).decisions.join("\n");
    expect(text).toMatch(/signs its caller in with `requireUser`.* own sign-in \(`memberMutation`, `memberQuery`\) may ask for more/);
    const files = CONVEX.steps.finished([]).map((step) => step.file);
    expect(files).toContain("test/behaviour/");
    expect(files).toContain("convex/_shared/auth.ts");
  });
});

describe("generated code of other projects", () => {
  it("keeps the components it uses, and the Env type of an older Convex", async () => {
    const root = await toolshed();
    const components = 'export declare const components: {\n  login: import("@example/login/_generated/component.js").ComponentApi<"login">;\n};\n';
    await write(root, { "convex/_generated/api.d.ts": (await read(root, "convex/_generated/api.d.ts")).replace("export declare const components: {};\n", components) });
    expect((await expectedConvexGenerated(root))["convex/_generated/api.d.ts"]).toBe(await read(root, "convex/_generated/api.d.ts"));
    const server = await read(root, "convex/_generated/server.d.ts");
    // Convex 1.41 writes no Env type without variables, and leaves out the two of its own.
    const none = server.replace(/type Env = \{[\s\S]*?\n\};\n/, "");
    await write(root, { "convex/_generated/server.d.ts": none });
    expect((await expectedConvexGenerated(root))["convex/_generated/server.d.ts"]).toBe(none);
    await write(root, { "convex/_generated/server.d.ts": server.replace(/type Env = \{[\s\S]*?\n\};/, "type Env = {\n  readonly OLD: string;\n};"), "convex/convex.config.ts": 'export default defineApp({ env: { KEY: v.string() } });\n' });
    expect((await expectedConvexGenerated(root))["convex/_generated/server.d.ts"]).toContain("type Env = {\n  readonly KEY: string;\n};");
  });

  it("has the modules Convex takes for modules", () => {
    expect(convexModulePaths(["a.ts", "schema.ts", "orders/schema.ts", "orders/schemas.ts", "orders/my file.ts", "x.test.ts", "_generated/api.js", "counter/convex.config.ts", "counter/public.ts", "convex.config.ts"])).toEqual(["a", "orders/schemas"]);
  });

  it("is proposed for a project with a login of its own, or none", async () => {
    const root = await toolshed({ "convex/auth.config.ts": null });
    const { detected, plan } = await recordedState(root);
    expect(CONVEX.exclude(detected, plan.tree)).toContain("convex/auth.config.ts");
    expect(asConfigV4(validateConfig(CONVEX.propose(detected)))).toMatchObject({ backend: { auth: { provider: "platform" } } });
  });
});
