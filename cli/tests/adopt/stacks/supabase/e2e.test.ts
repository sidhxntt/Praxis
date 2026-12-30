import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { referenceFolder } from "../../../../src/adopt/handover";
import { buildCli } from "../../../helpers/builtCli";
import { cleanupScratch, commit, expectValid, read, repository, snapshot, write } from "../../helpers";
import { moveCode, PLANTS, recordBehaviour } from "./handAdopted";

/*
 * A whole adoption of the plants project with everything real: the Supabase
 * CLI, its stack in Docker, Deno and npm. The agent's work is done by hand
 * (handAdopted.ts), so no model is needed. On the way it is tried whether a
 * changed database and a changed answer stop a stage when nothing in the
 * repository names them.
 *
 * Needs Docker, the Supabase CLI, Deno and the network, so it runs only with
 * PRAXIS_ADOPT_E2E=1.
 */
describe.skipIf(process.env.PRAXIS_ADOPT_E2E !== "1")("adopting the plants project (PRAXIS_ADOPT_E2E=1)", () => {
  afterAll(cleanupScratch);

  it("ends as a Praxis project with the same answers and the same database, verifies in full and takes new code", async () => {
    const cli = buildCli();
    const root = await repository({}, { fixture: PLANTS });
    // Never read: a run that did would answer with this key.
    await write(root, { "supabase/.env": "WEATHER_HOOK_KEY=the-real-one\n" });
    const run = (command: string, args: string[], env: NodeJS.ProcessEnv = {}) => {
      const { status, stdout, stderr } = spawnSync(command, args, { cwd: root, encoding: "utf8", env: { ...process.env, ...env }, timeout: 1_200_000, maxBuffer: 1 << 28 });
      return { status, stdout, output: stdout + stderr };
    };
    const adopt = (...args: string[]) => {
      const { stdout } = run(process.execPath, [cli.entry, "adopt", ...args, "--json"], { CI: "true" });
      const data = JSON.parse(stdout);
      expectValid(data);
      return data;
    };
    const succeed = (command: string, ...args: string[]) => {
      const { status, output } = run(command, args);
      expect(status, `${command} ${args.join(" ")}\n${output}`).toBe(0);
    };
    const rules = (data: { findings: Array<{ rule: string }> }) => data.findings.map((item) => item.rule);

    expect(adopt("--check").blockers).toEqual([]);
    expect(adopt()).toMatchObject({ ok: true, stage: "behaviour" });

    // Stage 1.
    recordBehaviour(root);
    commit(root, "record behaviour");
    const committed = await snapshot(root);
    const first = adopt("--next");
    expect(first.findings).toEqual([]);
    expect(first).toMatchObject({ ok: true, stage: "foundation" });
    expect(first.coverage).toHaveLength(12);
    const now = await snapshot(root);
    for (const [file, hash] of Object.entries(committed)) if (file !== "praxis.adoption.json") expect(now[file], file).toBe(hash);
    const recorded = JSON.parse(await read(root, "praxis.adoption.answers.json"));
    expect(recorded.database.policy['public.plants "people see their plants"']).toBe("permissive for select to public using ((auth.uid() = owner_id))");
    expect(JSON.stringify(recorded)).not.toMatch(/Water in the morning|only-for-tests/);
    commit(root, "add Praxis's files");

    // A role's setting, in a file no other check looks at.
    await write(root, { "supabase/roles.sql": "alter role authenticated set statement_timeout = '1min';\n" });
    commit(root, "roles");
    const planted = adopt("--next");
    expect(rules(planted)).toEqual(["adopt/database-changed"]);
    expect(planted.findings[0].message).toContain("the setting role authenticated statement_timeout is not what it was");
    await write(root, { "supabase/roles.sql": null });
    commit(root, "no roles");

    // Stage 2.
    const second = adopt("--next");
    expect(second.findings).toEqual([]);
    expect(second).toMatchObject({ ok: true, stage: "move" });

    // Stage 3, by hand, with the tools the steps name.
    moveCode(root, referenceFolder(root));
    succeed("npm", "install", "--no-audit", "--no-fund");
    // npm may leave out the binary of a package whose script it does not run; praxiflow verify falls back in the same way.
    const own = path.join(root, "node_modules/.bin/deno");
    const deno = existsSync(own) ? own : "deno";
    const config = ["--config", "supabase/functions/deno.json"];
    succeed(deno, "install", ...config, "--frozen=false", "--entrypoint", "supabase/functions/plant-report/index.ts", "supabase/functions/plant-report/due_test.ts", "supabase/functions/_shared/auth.ts");
    succeed(deno, "fmt", ...config);
    const card = await read(root, "supabase/functions/share-card/handler.ts");
    await write(root, { "supabase/functions/share-card/handler.ts": card.replace(', "Cache-Control": "public, max-age=60"', "") });
    commit(root, "move the code, and lose a header");
    const lost = adopt("--next");
    expect(rules(lost)).toEqual(["adopt/answer-changed"]);
    expect(lost.findings[0].message).toContain("the header cache-control is gone");
    await write(root, { "supabase/functions/share-card/handler.ts": card });
    commit(root, "the header again");

    const typeless = adopt("--next");
    expect(rules(typeless)).toEqual(["doctor/file-missing", "supabase/types-stale"]);
    const { defaultSupabaseTools } = await import("../../../../src/generators/supabase/tools");
    await write(root, { "types/database.ts": await defaultSupabaseTools.generateTypes(root, "plants", true) });
    commit(root, "types");
    const third = adopt("--next");
    expect(third.findings).toEqual([]);
    expect(third).toMatchObject({ ok: true, stage: "handover", logic: { compared: 9 } });
    commit(root, "the Praxis records");

    // Stage 4: verify in full and the generators, in the copy.
    const last = adopt("--next");
    expect(last.findings).toEqual([]);
    expect(last).toMatchObject({ ok: true, stage: null, files: ["praxis.adoption.answers.json", "praxis.adoption.json"] });
    commit(root, "adopted");

    // The project itself, with the commands a person runs.
    const praxiflow = (...args: string[]) => succeed(process.execPath, cli.entry, ...args);
    praxiflow("verify");
    praxiflow("doctor", "--architecture", "--strict");
    praxiflow("add", "function", "repot_reminder", "--auth", "user");
    praxiflow("add", "resource", "pots", "--fields", "color:string,size:int");
    praxiflow("sync");
    praxiflow("status");
    praxiflow("verify");
    expect(run("docker", ["ps", "--all", "--quiet", "--filter", "name=praxis-adopt-plants"]).stdout).toBe("");
  }, 3_600_000);
});
