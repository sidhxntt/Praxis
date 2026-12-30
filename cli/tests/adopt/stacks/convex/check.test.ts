import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runAdopt } from "../../../../src/adopt/adopt";
import { readFunctions, readRoutes } from "../../../../src/adopt/stacks/convex/functions";
import { adopt, cleanupScratch, commit, read, snapshot, write } from "../../helpers";
import { toolshed } from "./handAdopted";

/* praxiflow adopt --check on Convex projects: what is read, and which are refused and why. */

afterAll(cleanupScratch);

const codes = (data: { blockers: Array<{ code: string }> }) => data.blockers.map((blocker) => blocker.code);
const manifest = async (root: string, change: (json: Record<string, any>) => void): Promise<string> => {
  const json = JSON.parse(await read(root, "package.json"));
  change(json);
  return `${JSON.stringify(json, null, 2)}\n`;
};

describe("a Convex backend with a frontend beside it", () => {
  it("can be adopted, is described in full, and nothing is written", async () => {
    const root = await toolshed();
    const before = await snapshot(root);
    const { data, exitCode } = await adopt(root, "--check");
    expect({ exitCode, blockers: data.blockers, notes: data.notes }).toEqual({ exitCode: 0, blockers: [], notes: [] });
    expect(await snapshot(root)).toEqual(before);
    expect(data.detected).toMatchObject({
      stack: "convex", name: "toolshed", folder: null, packageManager: "npm",
      versions: { convex: "1.52.0", convexTest: "^0.0.76", typescript: "^6.0.3" },
      app: { build: "npm run build", test: "npm run test" },
      routes: [{ method: "GET", path: "/status", source: "convex/http.ts:7" }, { method: "POST", path: "/hooks/box", source: "convex/http.ts:13" }],
      crons: ["mark late loans"],
      tables: ["loans", "memberNotes", "tools"],
      environment: ["HOOK_SECRET", "LOGIN_ISSUER_URL"],
      authConfig: "convex/auth.config.ts",
      vitestConfig: "vitest.config.ts",
    });
    // Also those made with the project's own builders, by the path clients call.
    expect(data.detected.functions.map((item: Record<string, string>) => `${item.visibility} ${item.kind} ${item.path} (${item.builder})`)).toEqual([
      "public query admin/reports:totals (memberQuery)",
      "public action labels:print (action)",
      "public query loans:mine (memberQuery)",
      "public mutation loans:borrow (memberMutation)",
      "public mutation loans:giveBack (memberMutation)",
      "internal mutation loans:putInBox (internalMutation)",
      "internal mutation loans:markLate (internalMutation)",
      "public query memberNotes:get (memberQuery)",
      "public mutation memberNotes:set (memberMutation)",
      "public query tools:catalogue (query)",
      "public query tools:mine (memberQuery)",
      "public mutation tools:add (memberMutation)",
      "public mutation tools:retire (memberMutation)",
      "internal query tools:forLabel (internalQuery)",
    ]);
    // The frontend stays as it is, so the project is a backend to Praxis.
    expect(data.config).toMatchObject({ shape: "backend", backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" }, capabilities: { resolved: [] } } });
    // Nothing of the example feature, and no variable a deployment must have.
    expect(data.changes.files).toEqual(["convex/CHANGES.md", ...["auth.ts", "config.ts", "errors.ts", "http.ts", "idempotency.ts", "limits.json", "observability.ts", "rateLimit.ts"].map((file) => `convex/_shared/${file}`), "convex/convex.config.ts"]);
    expect(data.changes.dependencies).toEqual([]);
    const later = data.changes.later.map((item: { path: string }) => item.path);
    expect(later.filter((file: string) => file.startsWith("convex/notes/") || file.startsWith("convex/_generated/") || file === "convex/schema.ts")).toEqual([]);
    expect(later).toEqual(expect.arrayContaining(["eslint.config.mjs", "tests/foundation.test.ts", "convex/crons.ts"]));
  });

  it("starts with the lists to complete, and says how to test", async () => {
    const root = await toolshed();
    const { data } = await adopt(root);
    expect(data).toMatchObject({ ok: true, stage: "behaviour", files: ["praxis.adoption.json"] });
    const state = JSON.parse(await read(root, "praxis.adoption.json"));
    expect(state.functions).toHaveLength(11);
    expect(state.functions.map((item: { path: string }) => item.path)).not.toContain("loans:markLate");
    expect(state).toMatchObject({ stage: "behaviour", environment: { HOOK_SECRET: "", LOGIN_ISSUER_URL: "" }, app: { build: "npm run build", test: "npm run test" } });
    const text = data.steps.map((step: { do: string; code?: string }) => `${step.do}\n${step.code ?? ""}`).join("\n");
    for (const said of ["as nobody, as the owner and as another user", "x-test-identity", "/api/run/", "no deployment is touched", "Subscriptions"]) expect(text).toContain(said);
  });

  it("is found in a folder of a larger repository", async () => {
    const root = await toolshed({}, { folder: "backend" });
    const { data } = await adopt(root, "--check");
    expect({ blockers: data.blockers, folder: data.detected.folder }).toEqual({ blockers: [], folder: "backend" });
    expect((await adopt(path.dirname(root), "--check")).data.blockers).toMatchObject([{ code: "several-applications", fix: "Give its folder: praxiflow adopt --check --project backend." }]);
  });

  it("takes the part of a script that needs no deployment, and never runs the rest", async () => {
    const root = await toolshed();
    await write(root, { "package.json": await manifest(root, (json) => { Object.assign(json.scripts, { build: "npx convex deploy --deployment shed:tools:prod --cmd 'node web/build.mjs'", test: "npm run seed && vitest run", seed: "convex run seed:all" }); }) });
    commit(root);
    const { data } = await adopt(root, "--check");
    expect(data.blockers).toEqual([]);
    expect(data.detected.app).toEqual({ build: "node web/build.mjs", test: null });
    expect(data.notes).toEqual([expect.stringMatching(/^The script "build" works on a Convex deployment.* takes "node web\/build\.mjs" instead/), expect.stringMatching(/^The script "test" .* no test command;/)]);
  });

  it("is no workspace because pnpm keeps a setting in pnpm-workspace.yaml", async () => {
    const root = await toolshed({ "pnpm-workspace.yaml": "onlyBuiltDependencies:\n  - esbuild\n" });
    expect((await adopt(root, "--check")).data.blockers).toEqual([]);
    await write(root, { "pnpm-workspace.yaml": "packages:\n  - web\n" });
    commit(root);
    expect(codes((await adopt(root, "--check")).data)).toEqual(["several-applications"]);
  });

  it("notes a convex-test that cannot run every test the generators write", async () => {
    const root = await toolshed({ "package-lock.json": '{"packages":{"node_modules/convex":{"version":"1.41.0"},"node_modules/convex-test":{"version":"0.0.51"}}}\n' });
    const { data } = await adopt(root, "--check");
    expect(data.blockers).toEqual([]);
    expect(data.notes).toEqual([expect.stringMatching(/^convex-test 0\.0\.51 .* The adoption does not need it\.$/)]);
  });
});

describe("what cannot be adopted", () => {
  const nothing = { "convex/_generated/api.d.ts": null, "convex/_generated/api.js": null, "convex/_generated/dataModel.d.ts": null, "convex/_generated/server.d.ts": null, "convex/_generated/server.js": null };
  it.each<[string, string, (root: string) => Promise<Record<string, string | null>>, RegExp]>([
    ["is a Praxis project", "already-praxis", async () => ({ "praxis.config.json": "{}\n" }), /praxiflow status/],
    ["is a workspace", "several-applications", async (root) => ({ "package.json": await manifest(root, (json) => { json.workspaces = ["web"]; }) }), /its own package\.json and lockfile/],
    ["keeps its functions elsewhere", "functions-folder", async () => ({ "convex.json": '{ "functions": "backend/convex/" } // ours\n' }), /No function's path changes/],
    ["has functions in JavaScript", "not-typescript", async () => ({ "convex/old.js": "export const x = 1;\n" }), /path does not change/],
    ["has a component inside convex/", "local-component", async () => ({ "convex/counter/convex.config.ts": 'export default defineComponent("counter");\n', "convex/counter/public.ts": "export const x = 1;\n" }), /out of convex\/ first/],
    ["has no schema", "no-schema", async () => ({ "convex/schema.ts": null }), /Write the schema first/],
    ["has a table of that name", "foundation-tables", async (root) => ({ "convex/schema.ts": (await read(root, "convex/schema.ts")).replace("memberNotes: defineTable", "rateLimits: defineTable") }), /Rename the project's own/],
    ["asks for generated code in another form", "generated-form", async () => ({ "convex.json": '{"codegen":{"fileType":"ts"}}\n' }), /"codegen" out of convex\.json/],
    ["does not commit the generated code", "no-generated-code", async () => nothing, /commit convex\/_generated/],
    ["has an old Convex", "convex-version", async () => ({ "package-lock.json": '{"packages":{"node_modules/convex":{"version":"1.38.0"}}}\n' }), /Upgrade convex first/],
    ["has a Convex of the future", "convex-version", async (root) => ({ "package-lock.json": '{"packages":{"node_modules/convex":{"version":"2.0.1"}}}\n', "package.json": await manifest(root, (json) => { json.dependencies.convex = "^2.0.0"; }) }), /Wait for a Praxis release/],
    ["does not list convex", "no-convex", async (root) => ({ "package.json": await manifest(root, (json) => { delete json.dependencies.convex; }) }), /Install it/],
    ["names a deployment in its code", "deployment-address", async () => ({ "web/url.ts": '// for now\nexport const url = "https://calm-otter-417.convex.cloud";\n' }), /environment variable instead/],
    ["has no lockfile", "no-lockfile", async () => ({ "package-lock.json": null }), /commit the lockfile/],
  ])("%s: %s", async (_name, code, changes, fix) => {
    const root = await toolshed();
    await write(root, await changes(root));
    commit(root);
    const { data, exitCode } = await adopt(root, "--check");
    expect({ exitCode, codes: codes(data) }).toEqual({ exitCode: 1, codes: [code] });
    expect(data.blockers[0].fix).toMatch(fix);
    expect(data.files).toEqual([]);
  });

  it("is a frontend that only calls a backend somewhere else", async () => {
    const root = await toolshed({ convex: null });
    expect(codes((await adopt(root, "--check")).data)).toEqual(["no-functions"]);
  });

  it("reaches outside its folder, or is a member of a workspace", async () => {
    const root = await toolshed({ "convex/labels.ts": 'export { print } from "../../shared/labels";\n' }, { folder: "backend", others: { "package.json": '{"workspaces":["*"]}\n' } });
    expect(codes((await adopt(root, "--check")).data).sort()).toEqual(["outside-code", "workspace"]);
  });

  it("leaves addresses alone that only a test or an example has", async () => {
    const root = await toolshed({ "web/url.test.ts": '"https://calm-otter-417.convex.cloud";\n', "web/help.ts": 'export const example = "https://example-cat-123.convex.cloud"; // https://calm-otter-417.convex.cloud\n' });
    expect((await adopt(root, "--check")).data.blockers).toEqual([]);
  });

  it("refuses a configuration for something else", async () => {
    const root = await toolshed();
    const file = path.join(path.dirname(root), "other.json");
    const convex = { architecture: "serverless", platform: "convex", auth: { provider: "platform" } };
    for (const [config, message] of [
      [{ shape: "backend", backend: { ...convex, platform: "supabase" }, packageManager: "npm" }, /does not describe a Convex backend/],
      [{ shape: "backend", backend: { ...convex, auth: { provider: "clerk" } }, packageManager: "npm" }, /adds sign-in or capabilities/],
      [{ shape: "backend", backend: convex, packageManager: "pnpm" }, /lockfile is npm's/],
    ] as const) {
      await write(path.dirname(file), { "other.json": JSON.stringify({ schemaVersion: 4, name: "shed", ...config }) });
      await expect(runAdopt({ project: root, check: true, config: file })).rejects.toThrow(message);
    }
  });
});

describe("reading the functions", () => {
  const files = (code: Record<string, string>) => new Map(Object.entries(code));

  it("follows builders made of builders, whatever they are called", () => {
    const { functions, made } = readFunctions(files({
      "convex/lib/fn.ts": 'import { query as rawQuery, mutation } from "../_generated/server";\nconst checked = withErrors(rawQuery);\nexport const signedIn = zCustomQuery(\n  checked,\n  who,\n);\nexport const plain = mutation;\nexport const cron: Builder = customMutation<X>(internalMutation, who);\n',
      "convex/posts.ts": "export const list = signedIn({ args: {} });\nexport const add = plain({});\n// export const gone = signedIn({});\nexport const sweep = cron({});\nexport const helper = () => signedIn;\nexport default signedIn({});\nexport const hook = httpAction(async () => new Response());\n",
      "convex/posts.test.ts": "export const no = signedIn({});\n",
      "convex/_generated/server.d.ts": "",
    }));
    expect(functions.map((item) => `${item.path} ${item.visibility} ${item.kind} ${item.source}`)).toEqual([
      "posts:list public query convex/posts.ts:1", "posts:add public mutation convex/posts.ts:2", "posts:sweep internal mutation convex/posts.ts:4", "posts:default public query convex/posts.ts:6",
    ]);
    expect(made).toEqual({ "convex/posts.ts": { list: "signedIn", add: "plain", sweep: "cron", default: "signedIn", hook: "httpAction" } });
  });

  it("reads routes with a path or a prefix, in any order", () => {
    const http = files({ "convex/http.ts": 'const http = httpRouter();\nhttp.route({ method: "GET", pathPrefix: "/files/", handler: serve });\nhttp.route({\n  path: "/hook",\n  method: "POST",\n  handler: httpAction(async () => { return x; }),\n});\nauth.registerRoutes(http);\n' });
    expect(readRoutes(http).map((item) => `${item.method} ${item.path}`)).toEqual(["GET /files/*path", "POST /hook"]);
    expect(readFunctions(http).made).toEqual({ "convex/http.ts": { "GET /files/*": "httpAction", "POST /hook": "httpAction" } });
  });
});
