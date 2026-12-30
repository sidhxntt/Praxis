import { spawnSync } from "node:child_process";
import { cpSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { referenceFolder } from "../../../../src/adopt/handover";
import { freePort, withApplication, withSandbox } from "../../../../src/adopt/sandbox";
import { buildCli } from "../../../helpers/builtCli";
import { cleanupScratch, commit, expectValid, git, read, snapshot, write } from "../../helpers";
import { ADOPTED, moveCode, shed, withGoose } from "./handAdopted";

/*
 * A whole adoption of the flat Gin API with everything real: Go, the
 * project's own migration tool, PostgreSQL and Compose in Docker, the linters
 * and the application. The agent's work is done by hand (handAdopted.ts), so
 * no model is needed. The project's .env names a listener that fails the test
 * on any connection. Once with golang-migrate, whose files a command applies,
 * at a repository's root; and once with goose, whose files the application
 * applies as it starts, in a table of its own name, in the folder of a larger
 * repository.
 *
 * Needs Go, Docker and the network, so it runs only with PRAXIS_ADOPT_E2E=1.
 * PRAXIS_TEST_CLI_ENTRY tries the dist/index.js of an unpacked npm package
 * instead of this source. PRAXIS_ADOPT_GRADE_GIN=<folder> grades an adoption
 * of the same API that an agent did, with the behaviour tests it never saw.
 */
const enabled = process.env.PRAXIS_ADOPT_E2E === "1";

afterAll(cleanupScratch);

describe.skipIf(!enabled)("adopting the flat Gin API (PRAXIS_ADOPT_E2E=1)", () => {
  it.each<[string, Record<string, string | null>, string | undefined]>([
    ["golang-migrate, at the root", {}, undefined],
    ["goose at start, in a folder", withGoose("shed_versions"), "server"],
  ])("ends as a Praxis project that behaves as before, verifies in full and takes new code (%s)", async (_name, changes, folder) => {
    const cli = buildCli();
    let connections = 0;
    const listener = net.createServer((socket) => { connections += 1; socket.destroy(); });
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
    const live = `postgresql://app:sekrit@127.0.0.1:${(listener.address() as net.AddressInfo).port}/live`;
    const root = await shed({ ...changes, "go.sum": null }, { branch: null, folder });
    const top = folder ? path.dirname(root) : root;
    const outside = async () => Object.fromEntries(Object.entries(await snapshot(top, [".git"])).filter(([file]) => folder && !file.startsWith(`${folder}/`)));
    const run = (command: string, args: string[], env: NodeJS.ProcessEnv = {}, cwd = root) => {
      const { status, stdout, stderr } = spawnSync(command, args, { cwd, encoding: "utf8", env: { ...process.env, DATABASE_URL: live, ...env }, timeout: 1_500_000 });
      return { status, stdout, output: stdout + stderr };
    };
    const adopt = (...args: string[]) => {
      const { stdout, output, status } = run(process.execPath, [cli.entry, "adopt", ...args, "--json"], { CI: "true", PRAXIS_VERIFY_DATABASE_URL: live });
      expect(stdout, output).toMatch(/^\{/);
      const data = JSON.parse(stdout);
      expectValid(data);
      return { data, status };
    };
    const go = (...args: string[]) => {
      const { status, output } = run("go", args);
      expect(status, `go ${args.join(" ")}\n${output}`).toBe(0);
    };
    go("mod", "tidy");
    commit(root, "go.sum");
    git(root, "switch", "--quiet", "--create", "adopt-praxis");
    await write(root, { ".env": `DATABASE_URL=${live}\nADMIN_NAME=real\n` });

    expect(adopt("--check").data.blockers).toEqual([]);
    expect(adopt().status).toBe(0);
    if (folder) await write(top, { "mobile/lib/main.dart": "void main() { print(1); } // not committed\n" });

    // Stage 1, by hand: the tests, and a value for the one variable the API needs.
    cpSync(path.join(ADOPTED, "test"), path.join(root, "test"), { recursive: true });
    const correct = async (change: (state: any) => void) => {
      const state = JSON.parse(await read(root, "praxis.adoption.json"));
      change(state);
      await write(root, { "praxis.adoption.json": `${JSON.stringify(state, null, 2)}\n` });
    };
    await correct((state) => {
      expect(state.environment).toEqual({ ADMIN_NAME: "" });
      expect(state).toMatchObject({ migratesAtStart: folder !== undefined, migrationTool: folder ? { name: "goose", table: "shed_versions" } : { name: "golang-migrate" } });
      state.environment.ADMIN_NAME = "the-keeper";
    });
    commit(root, "record behaviour");
    const committed = await snapshot(root);
    const first = adopt("--next");
    expect(first.data.findings).toEqual([]);
    expect(first.data).toMatchObject({ ok: true, stage: "foundation" });
    expect(first.data.coverage.map((item: { statuses: number[] }) => item.statuses.some((status) => status < 400))).toEqual(Array(9).fill(true));
    const now = await snapshot(root);
    for (const [file, hash] of Object.entries(committed)) if (!/^(go\.mod|praxis\.adoption\.json)$/.test(file)) expect(now[file], file).toBe(hash);

    // Stage 2, by hand: the one step it gave.
    go("mod", "tidy");
    expect(run("gofmt", ["-l", "."]).output).toBe("");
    commit(root, "add Praxis's files");
    if (folder) {
      await write(top, { "web/app/layout.tsx": "export default null;\n" });
      git(top, "add", "web");
      git(top, "commit", "--quiet", "--message", "other people's work");
    }
    const theirs = await outside();
    const second = adopt("--next");
    expect(second.data.findings).toEqual([]);
    expect(second.data).toMatchObject({ ok: true, stage: "move" });

    // Stage 3, by hand: the code moved and merged with the reference.
    expect(second.data.steps[1].file).toBe(referenceFolder(root));
    moveCode(root, referenceFolder(root), JSON.parse(await read(root, "praxis.adoption.json")));
    if (folder) await write(root, { "docker-compose.yml": (await read(root, "docker-compose.yml")).replace(/^name: .*$/m, "name: toolshed") });
    await correct((state) => { state.app.build = "go build -o ./.praxis-adopt/app ./cmd/api"; });
    go("mod", "tidy");
    expect(run("gofmt", ["-l", "."]).output).toBe("");
    commit(root, "move the code");
    const third = adopt("--next");
    expect(third.data.findings).toEqual([]);
    expect(third.data).toMatchObject({ ok: true, stage: "handover" });
    expect(third.data.logic.compared).toBeGreaterThan(25);
    expect(await read(root, "docs/decisions/0002-adopt-praxis.md")).toMatch(/## Commands that changed[\s\S]*go build \.\/cmd\/server/);
    commit(root, "the Praxis records");

    // Stage 4: verify in full and the generators, in the copy.
    const last = adopt("--next");
    expect(last.data.findings).toEqual([]);
    expect(last.data).toMatchObject({ ok: true, stage: null, files: ["praxis.adoption.answers.json", "praxis.adoption.json"] });
    commit(root, "adopted");
    // Praxis changed nothing of theirs, committed or not.
    expect(await outside()).toEqual(theirs);

    // The project itself, with the commands a person runs.
    const praxiflow = (...args: string[]) => {
      const { status, output } = run(process.execPath, [cli.entry, ...args, ...(folder ? ["--project", folder] : [])], {}, top);
      expect(status, `praxiflow ${args.join(" ")}\n${output}`).toBe(0);
    };
    praxiflow("add", "resource", "invoices", "--fields", "title:string,total:int");
    praxiflow("add", "endpoint", "loans", "GET", "/loans/{id}/receipt");
    praxiflow("add", "migration", "note_the_shelf");
    const migrations = git(root, "ls-files", "--others", "--exclude-standard", "db/migrations").trim().split("\n").map((file) => path.basename(file));
    expect(migrations.map((file) => file.replace(/^\d+/, "")).sort()).toEqual(folder ? ["_create_invoices.sql", "_note_the_shelf.sql"] : ["_create_invoices.down.sql", "_create_invoices.up.sql", "_note_the_shelf.down.sql", "_note_the_shelf.up.sql"]);
    praxiflow("verify");
    praxiflow("doctor", "--architecture", "--strict");
    // A capability brings Go files that import the project's packages by their path.
    praxiflow("add", "capability.redis-cache", "--no-install");
    go("mod", "tidy");
    go("build", "./...");
    for (const command of ["upgrade", "status", "doctor"]) praxiflow(command);
    expect(await outside()).toEqual(theirs);

    expect(connections).toBe(0);
    listener.close();
  }, 3_600_000);
});

const graded = process.env.PRAXIS_ADOPT_GRADE_GIN;

describe.skipIf(!graded)("an adoption an agent did (PRAXIS_ADOPT_GRADE_GIN)", () => {
  it("answers the behaviour tests the agent never saw", async () => {
    await withSandbox(path.resolve(graded!), { image: "postgres:17-alpine", databaseVariables: ["DATABASE_URL"], environment: { ADMIN_NAME: "the-keeper" }, query: "?sslmode=disable" }, async (sandbox) => {
      const env = sandbox.env(sandbox.databases.behaviour);
      for (const command of ["go build -o ./.praxis-adopt/app ./cmd/api", "go run ./cmd/migrate"]) {
        const result = await sandbox.run(command, env);
        expect(result.code, `${command}\n${result.output}`).toBe(0);
      }
      cpSync(path.join(ADOPTED, "test/behaviour"), path.join(sandbox.directory, "hidden"), { recursive: true });
      const port = await freePort();
      const started = await withApplication({ command: "./.praxis-adopt/app", cwd: sandbox.directory, env: { ...env, PORT: String(port) } }, port, () =>
        sandbox.run([process.execPath, "--test", "--test-concurrency=1", "hidden/"], { ...env, BASE_URL: `http://127.0.0.1:${port}` }));
      expect(started.problem, started.output).toBeUndefined();
      expect(started.value!.code, started.value!.output).toBe(0);
    });
  }, 900_000);
});
