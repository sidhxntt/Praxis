import { spawnSync } from "node:child_process";
import { cpSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { referenceFolder } from "../../../../src/adopt/handover";
import { generatedFolder } from "../../../../src/adopt/stacks/convex/checks";
import { buildCli } from "../../../helpers/builtCli";
import { cleanupScratch, commit, expectValid, git, read, repository, snapshot, write } from "../../helpers";
import { FIXTURES, FLAT, moveCode, TEST_VALUES, TO_READ } from "./handAdopted";

/*
 * A whole adoption of the flat Convex project with everything real: npm, the
 * Convex CLI with a local backend, TypeScript, ESLint and Vitest. The agent's
 * work is done by hand (handAdopted.ts), so no model is needed. At each stage
 * a rule is broken first, and must be found. Once in a repository of its own,
 * and once as a folder of a larger one.
 *
 * Needs the network and no Docker: the first time, Convex downloads its
 * backend. It runs only with PRAXIS_ADOPT_E2E=1.
 */
const enabled = process.env.PRAXIS_ADOPT_E2E === "1";

afterAll(cleanupScratch);

describe.skipIf(!enabled)("adopting the flat Convex project (PRAXIS_ADOPT_E2E=1)", () => {
  it.each([undefined, "backend"])("ends as a Praxis project that behaves as before, verifies in full and takes new code (folder: %s)", async (folder) => {
    const cli = buildCli();
    const root = await repository({}, { fixture: FLAT, branch: null, folder });
    const top = folder ? path.dirname(root) : root;
    const outside = async () => Object.fromEntries(Object.entries(await snapshot(top, [".git"])).filter(([file]) => folder && !file.startsWith(`${folder}/`)));
    // A deployment the shell names must not be reached, and its key not passed on.
    const elsewhere = { CONVEX_DEPLOYMENT: "prod:somebody-elses-1", CONVEX_DEPLOY_KEY: "prod:somebody-elses-1|not-a-key" };
    const run = (command: string, args: string[], env: NodeJS.ProcessEnv = elsewhere) => {
      const { status, stdout, stderr } = spawnSync(command, args, { cwd: root, encoding: "utf8", env: { ...process.env, CI: "true", ...env }, timeout: 900_000 });
      return { status, stdout, output: stdout + stderr };
    };
    const adopt = (...args: string[]) => {
      const { stdout, status } = run(process.execPath, [cli.entry, "adopt", ...args, "--json"]);
      const data = JSON.parse(stdout);
      expectValid(data);
      return { data, status };
    };
    const npm = (...args: string[]) => {
      const { status, output } = run("npm", args, {});
      expect(status, `npm ${args.join(" ")}\n${output}`).toBe(0);
    };
    /** Breaks something, expects these rules and nothing written, and puts it back. */
    const planted = async (changes: Record<string, string>, rules: string[], message: RegExp) => {
      await write(root, changes);
      commit(root, "planted");
      const { data, status } = adopt("--next");
      expect({ status, files: data.files, rules: [...new Set(data.findings.map((item: { rule: string }) => item.rule))] }, JSON.stringify(data.findings, null, 1)).toEqual({ status: 1, files: [], rules });
      expect(data.findings.map((item: { message: string }) => item.message).join("\n")).toMatch(message);
      git(root, "reset", "--quiet", "--hard", "HEAD~1");
    };
    const state = async (change: (json: Record<string, any>) => void) => {
      const json = JSON.parse(await read(root, "praxis.adoption.json"));
      change(json);
      return { "praxis.adoption.json": `${JSON.stringify(json, null, 2)}\n` };
    };

    npm("install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund");
    commit(root, "lockfile");
    git(root, "switch", "--quiet", "--create", "adopt-praxis");
    const theirs = await outside();
    expect(adopt("--check").data.blockers).toEqual([]);
    expect(adopt().status).toBe(0);

    // Stage 1, by hand: the tests, and test values for the two variables. Without them, the backend says what it lacks.
    cpSync(path.join(FIXTURES, "behaviour"), path.join(root, "test/behaviour"), { recursive: true });
    commit(root, "record behaviour");
    const lacking = adopt("--next").data;
    expect(lacking.findings).toMatchObject([{ rule: "adopt/push", message: expect.stringContaining("LOGIN_ISSUER_URL"), fix: expect.stringContaining("HOOK_SECRET, LOGIN_ISSUER_URL") }]);
    await write(root, await state((json) => { Object.assign(json.environment, TEST_VALUES); }));
    commit(root, "test values");
    await planted(await state((json) => { json.functions = json.functions.filter((item: { path: string }) => item.path !== "labels:print"); }), ["adopt/function-unlisted"], /labels:print/);
    const committed = await snapshot(root);
    const first = adopt("--next");
    expect(first.data.findings).toEqual([]);
    expect(first.data).toMatchObject({ ok: true, stage: "foundation" });
    expect(first.data.coverage.map((item: { statuses: number[] }) => item.statuses.includes(200))).toEqual(Array(13).fill(true));
    const now = await snapshot(root);
    for (const [file, hash] of Object.entries(committed)) if (file !== "praxis.adoption.json") expect(now[file], file).toBe(hash);
    const answers = JSON.parse(await read(root, "praxis.adoption.answers.json"));
    expect(Object.keys(answers.backend.tables)).toEqual(["loans", "memberNotes", "tools"]);
    expect(answers.answers["POST /api/run/loans/borrow 560"].fields).toMatchObject({ "errorData.code": "string" });
    expect(JSON.stringify(answers.answers)).not.toMatch(/Drill|for-tests-only/);

    // Stage 2, by hand: exactly the steps it gave.
    const code = first.data.steps.find((step: { file?: string }) => step.file === "convex/schema.ts").code as string;
    await write(root, { "convex/schema.ts": (await read(root, "convex/schema.ts")).replace("\n});\n", `\n${code}\n});\n`) });
    commit(root, "add Praxis's files");
    const stale = adopt("--next").data;
    expect(stale.findings).toMatchObject([{ rule: "adopt/generated-code", fix: expect.stringContaining(generatedFolder(root)) }]);
    cpSync(generatedFolder(root), path.join(root, "convex/_generated"), { recursive: true });
    commit(root, "the generated code");
    const schema = await read(root, "convex/schema.ts");
    await planted({ "convex/schema.ts": schema.replace("late: v.optional(v.boolean())", "late: v.boolean()") }, ["adopt/schema-changed"], /The table loans is not what it was: its fields/);
    const second = adopt("--next");
    expect(second.data.findings).toEqual([]);
    expect(second.data).toMatchObject({ ok: true, stage: "move" });

    // Stage 3, by hand: the code moved and merged with the reference.
    expect(second.data.steps[1].file).toBe(referenceFolder(root));
    await moveCode(root, referenceFolder(root));
    npm("install", "--no-audit", "--no-fund");
    // The list ESLint writes for the old code is the one the fixture has.
    const suppressions = await read(root, "eslint-suppressions.json");
    await write(root, { "eslint-suppressions.json": null });
    run("npx", ["eslint", "convex", "tests", "--suppress-all"], {});
    expect(JSON.parse(await read(root, "eslint-suppressions.json"))).toEqual(JSON.parse(suppressions));
    commit(root, "move the code");

    const [tools, handler, loans, http, crons, test] = await Promise.all(["convex/tools.ts", "convex/tools/handler.ts", "convex/loans.ts", "convex/http.ts", "convex/crons.ts", "test/behaviour/toolshed.behaviour.mjs"].map((file) => read(root, file)));
    // An answer without a field, and another error.
    await planted({ "convex/tools/handler.ts": handler.replace("name: tool.name, dailyFee: tool.dailyFee }));", "name: tool.name }));") }, ["adopt/build"], /dailyFee/);
    await planted({ "convex/tools/handler.ts": handler.replace(".order(\"desc\")", ".order(\"asc\")") }, ["adopt/behaviour"], /a tool is added, listed/);
    // A field no test asks for, and an error with another code.
    await planted({ "convex/tools/handler.ts": handler.replace('    .order("desc")\n    .collect();', '    .order("desc")\n    .collect()\n    .then((tools) => tools.map(({ retired: _retired, ...tool }) => tool));') }, ["adopt/answer-changed"], /tools\/mine \(200\)[\s\S]*the field value\[\]\.retired \(boolean\) is gone/);
    await planted({ "convex/tools/handler.ts": handler.replace('fail("NOT_YOURS", "Only its owner can retire', 'fail("NOT_FOUND", "Only its owner can retire') }, ["adopt/behaviour"], /NOT_YOURS/);
    await planted({ "test/behaviour/toolshed.behaviour.mjs": `${test}// tidied\n` }, ["adopt/behaviour-changed"], /changed after it passed/);
    // Functions, routes, jobs and scripts.
    await planted({ "convex/tools.ts": `${tools}\nexport { mine as list } from "./loans";\n` }, ["adopt/function-new"], /new public query, tools:list/);
    await planted({ "convex/loans.ts": loans.replace("putInBox = internalMutation", "putInBox = mutation").replace("{ internalMutation }", "{ internalMutation, mutation }") }, ["adopt/function-changed"], /internal mutation loans:putInBox is not what it was: it is public/);
    await planted({ "convex/http.ts": http.replace("/hooks/box", "/hooks/door"), "convex/crons.ts": crons.replace("hourUTC: 3", "hourUTC: 4") }, ["adopt/route-gone", "adopt/route-new", "adopt/job-changed"], /mark late loans/);
    await planted({ "package.json": (await read(root, "package.json")).replace("node web/server.mjs", "node web/index.mjs") }, ["adopt/start-changed"], /"start" ran/);
    await planted({ "convex/convex.config.ts": (await read(root, "convex/convex.config.ts")).replace("HOOK_SECRET: v.optional(v.string())", "HOOK_SECRET: v.optional(v.string()),\n    REGION: v.string()") }, ["adopt/push"], /REGION/);
    // Code in the wrong layer: the copied tests see the database outside a handler.ts, and verify the rest.
    await planted({ "convex/labels.ts": `${await read(root, "convex/labels.ts")}\nexport const peek = (ctx: { db: unknown }) => ctx.db;\n` }, ["adopt/tests"], /labels\.ts reaches the database outside a handler\.ts/);
    await planted({ "convex/_shared/lending.ts": `export { feeFor } from "../loans/handler";\nimport "../loans/handler";\n${await read(root, "convex/_shared/lending.ts")}` }, ["eslint/praxis/no-cross-feature-imports"], /imports the feature file/);

    const third = adopt("--next");
    expect(third.data.findings).toEqual([]);
    expect(third.data).toMatchObject({ ok: true, stage: "handover", logic: { compared: 28 } });
    expect(third.data.logic.functions.map((item: { name: string }) => item.name).sort()).toEqual(TO_READ);
    expect(await read(root, "docs/decisions/0002-adopt-praxis.md")).toContain("boxKey()");
    commit(root, "the Praxis records");

    // Stage 4: verify in full and the generators, in the copy.
    const last = adopt("--next");
    expect(last.data.findings).toEqual([]);
    expect(last.data).toMatchObject({ ok: true, stage: null, files: ["praxis.adoption.answers.json", "praxis.adoption.json"] });
    commit(root, "adopted");
    expect(await outside()).toEqual(theirs);

    // The project itself, with the commands a person runs.
    const praxiflow = (...args: string[]) => {
      const { status, output } = run(process.execPath, [cli.entry, ...args], {});
      expect(status, `praxiflow ${args.join(" ")}\n${output}`).toBe(0);
    };
    praxiflow("verify");
    praxiflow("doctor", "--architecture", "--strict");
    praxiflow("add", "resource", "wishes", "--fields", "title:string,price:int");
    praxiflow("add", "function", "tools", "rename", "--auth", "user", "--kind", "mutation");
    praxiflow("add", "function", "loans", "ping", "--auth", "public");
    praxiflow("add", "internal", "reports", "refresh");
    praxiflow("add", "migration", "add_wish_note");
    praxiflow("verify");
    praxiflow("status");
  }, 3_600_000);
});
