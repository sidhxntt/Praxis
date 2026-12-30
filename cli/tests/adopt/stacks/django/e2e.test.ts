import { spawnSync } from "node:child_process";
import { cpSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { referenceFolder } from "../../../../src/adopt/handover";
import { withSandbox } from "../../../../src/adopt/sandbox";
import { askingFor, Facts, parseAnswer } from "../../../../src/adopt/stacks/django/runtime";
import { buildCli } from "../../../helpers/builtCli";
import { cleanupScratch, commit, expectValid, git, read, snapshot, write } from "../../helpers";
import { ADOPTED, moveCode, shed } from "./handAdopted";

/*
 * A whole adoption of the Django fixture with everything real: uv or PDM,
 * Django, gunicorn, pytest, mypy, PostgreSQL and Compose in Docker. The
 * agent's work is done by hand (handAdopted.ts), so no model is needed. The
 * caller's DATABASE_URL and the project's .env name a listener that fails the
 * test on any connection. At the end, a database the old code migrated is
 * migrated with the new code, and must be the same as a new one.
 *
 * Needs Docker, uv, PDM and the network, so it runs only with
 * PRAXIS_ADOPT_E2E=1. PRAXIS_ADOPT_TOOL=uv or pdm runs one of the two.
 */
const enabled = process.env.PRAXIS_ADOPT_E2E === "1";
const only = process.env.PRAXIS_ADOPT_TOOL;

afterAll(cleanupScratch);

describe.skipIf(!enabled)("adopting the Django API (PRAXIS_ADOPT_E2E=1)", () => {
  it.each(([["uv", undefined], ["pdm", "services/shed"]] as const).filter(([tool]) => !only || tool === only))("ends as a Praxis project that behaves as before, verifies in full and takes new code (%s, folder: %s)", async (tool, folder) => {
    const cli = buildCli();
    let connections = 0;
    const listener = net.createServer((socket) => { connections += 1; socket.destroy(); });
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
    const live = `postgresql://app:sekrit@127.0.0.1:${(listener.address() as net.AddressInfo).port}/live`;
    // PDM takes the first Python on PATH the project allows; uv brings one.
    const python = path.dirname(spawnSync("uv", ["python", "find", ">=3.12,<3.15"], { encoding: "utf8" }).stdout.trim());
    const environment = { ...process.env, PATH: `${python}${path.delimiter}${process.env.PATH}`, DATABASE_URL: live };
    process.env.PATH = environment.PATH;
    const toml = (await read(path.join(ADOPTED, "../django-shed"), "pyproject.toml")).replace("[tool.uv]\npackage = false", "[tool.pdm]\ndistribution = false");
    const root = await shed(tool === "pdm" ? { "uv.lock": null, "pyproject.toml": toml } : {}, { folder, branch: null });
    const run = (command: string, args: string[], cwd = root) => {
      const { status, stdout, stderr } = spawnSync(command, args, { cwd, encoding: "utf8", env: environment, timeout: 900_000, maxBuffer: 64 * 1024 * 1024 });
      return { status, stdout, output: stdout + stderr };
    };
    const must = (command: string, ...args: string[]) => {
      const { status, output } = run(command, args);
      expect(status, `${command} ${args.join(" ")}\n${output.slice(-6000)}`).toBe(0);
    };
    const adopt = (...args: string[]) => {
      const { stdout, status } = run(process.execPath, [cli.entry, "adopt", ...args, "--json"]);
      const data = JSON.parse(stdout);
      expectValid(data);
      return { data, status };
    };
    if (tool === "pdm") {
      must("pdm", "lock");
      commit(root, "lockfile");
    }
    git(root, "switch", "--quiet", "--create", "adopt-praxis");
    const old = path.join(path.dirname(root), "old");
    cpSync(root, old, { recursive: true, filter: (file) => !file.includes(`${path.sep}.git${path.sep}`) });
    await write(root, { ".env": `DATABASE_URL=${live}\nSECRET_KEY=real\n` });

    expect(adopt("--check").data).toMatchObject({ blockers: [], detected: { packageManager: tool, folder: folder ?? null } });
    expect(adopt().status).toBe(0);

    // Stage 1, by hand: the tests. Every variable of this API has a default.
    cpSync(path.join(ADOPTED, "test"), path.join(root, "test"), { recursive: true });
    commit(root, "record behaviour");
    const committed = await snapshot(root, [".git", ".venv"]);
    const first = adopt("--next");
    expect(first.data.findings).toEqual([]);
    expect(first.data).toMatchObject({ ok: true, stage: "foundation" });
    expect(first.data.coverage.every((item: { statuses: number[] }) => item.statuses.some((status) => status < 400))).toBe(true);
    const now = await snapshot(root, [".git", ".venv"]);
    for (const [file, hash] of Object.entries(committed)) if (!/^(pyproject\.toml|praxis\.adoption\.json)$/.test(file)) expect(now[file], file).toBe(hash);

    // Stage 2, by hand: the lockfile.
    must(tool, "lock");
    commit(root, "add Praxis's files");
    const second = adopt("--next");
    expect(second.data.findings).toEqual([]);
    expect(second.data).toMatchObject({ ok: true, stage: "move" });

    // Stage 3, by hand: the code moved and merged with the reference, then formatted and described with the project's own tools.
    moveCode(root, referenceFolder(root));
    if (folder) await write(root, { "docker-compose.yml": `name: shed\n${(await read(root, "docker-compose.yml")).replace(/^name: .*\n/m, "")}` });
    must(tool, "lock");
    must(tool, ...(tool === "uv" ? ["sync", "--locked"] : ["install", "--check", "--frozen-lockfile"]));
    for (const args of [["format", "."], ["check", "--fix", "."], ["format", "."]]) must(tool, "run", "ruff", ...args);
    must(tool, "run", "python", "manage.py", "openapi");
    commit(root, "move the code");
    const third = adopt("--next");
    expect(third.data.findings).toEqual([]);
    expect(third.data).toMatchObject({ ok: true, stage: "handover", logic: { compared: 23, unread: [] } });
    expect(await read(root, "docs/decisions/0002-adopt-praxis.md")).toContain("## Code to read");
    commit(root, "the Praxis records");

    // Stage 4: verify in full and the generators, in the copy.
    const last = adopt("--next");
    expect(last.data.findings).toEqual([]);
    expect(last.data).toMatchObject({ ok: true, stage: null, files: ["praxis.adoption.answers.json", "praxis.adoption.json"] });
    commit(root, "adopted");

    // Databases: one the old code made and the new code migrates, and a new one.
    const uvRun = [tool, "run"];
    await withSandbox(root, { image: "postgres:16-alpine", databaseVariables: ["DATABASE_URL"], environment: {} }, async ({ databases, env, copy, run: inCopy }) => {
      const migrate = [...uvRun, "python", "manage.py", "migrate", "--noinput"];
      must(tool, tool === "uv" ? "sync" : "install");
      const before = spawnSync(tool, migrate.slice(1), { cwd: old, encoding: "utf8", env: { ...environment, DATABASE_URL: databases.tests } });
      expect(before.status, before.stderr).toBe(0);
      const facts = async (database: string): Promise<Facts> => {
        for (const command of [tool === "uv" ? "uv sync --locked" : "pdm install --check --frozen-lockfile", migrate, [...uvRun, ...askingFor("facts")]]) {
          const result = await inCopy(command, env(database));
          expect(result.code, `${copy} ${String(command).slice(0, 80)}\n${result.output}`).toBe(0);
          if (command.length > 5 && Array.isArray(command) && command.includes("shell")) return parseAnswer(result.output)!;
        }
        throw new Error("unreachable");
      };
      const [migrated, fresh] = [await facts(databases.tests), await facts(databases.behaviour)];
      expect(migrated.database).toEqual(fresh.database);
      expect([...migrated.migrations].sort()).toEqual([...fresh.migrations].sort());
      expect(migrated.permissions).toEqual(fresh.permissions);
      expect(migrated.migrations).toContain("lending.0003_late_fee");
    });

    // The project itself, with the commands a person runs.
    const praxiflow = (...args: string[]) => must(process.execPath, cli.entry, ...args);
    praxiflow("verify");
    praxiflow("doctor", "--architecture", "--strict");
    praxiflow("add", "resource", "repairs", "--fields", "title:string,cents:int,loanId:ref(loans)?");
    praxiflow("add", "endpoint", "loans", "GET", "/loans/{id}/receipt");
    praxiflow("add", "migration", "note_the_move");
    praxiflow("verify");
    for (const command of ["status", "sync", "upgrade", "doctor"]) praxiflow(command);

    expect(connections).toBe(0);
    listener.close();
  }, 1_800_000);
});
