import { spawnSync } from "node:child_process";
import { cpSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { referenceFolder } from "../../src/adopt/handover";
import { freePort, withApplication, withSandbox } from "../../src/adopt/sandbox";
import { buildCli } from "../helpers/builtCli";
import { moveCode } from "./handAdopted";
import { cleanupScratch, commit, expectValid, FIXTURES, fromOlderPraxis, git, read, repository, snapshot, write } from "./helpers";

/*
 * A whole adoption of the flat Express API with everything real: npm, Prisma,
 * PostgreSQL and Compose in Docker, Jest and the application. The agent's work
 * is done by hand (handAdopted.ts), so no model is needed. The project's .env
 * names a listener that fails the test on any connection. Once in a repository
 * of its own, and once as the folder of a larger one, where other people
 * commit, and leave work uncommitted, while the adoption goes on.
 *
 * Needs Docker and the network, so it runs only with PRAXIS_ADOPT_E2E=1. Set
 * PRAXIS_TEST_CLI_ENTRY to the dist/index.js of an unpacked npm package to
 * try that instead of this source.
 *
 * PRAXIS_ADOPT_GRADE=<folder> grades an adoption of the same API that an agent
 * did: the behaviour tests of the fixture, which it never saw, run against it.
 */
const enabled = process.env.PRAXIS_ADOPT_E2E === "1";

afterAll(cleanupScratch);

describe.skipIf(!enabled)("adopting the flat Express API (PRAXIS_ADOPT_E2E=1)", () => {
  it.each([undefined, "server"])("ends as a Praxis project that behaves as before, verifies in full and takes new code (folder: %s)", async (folder) => {
    const cli = buildCli();
    let connections = 0;
    const listener = net.createServer((socket) => { connections += 1; socket.destroy(); });
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
    const live = `postgresql://app:sekrit@127.0.0.1:${(listener.address() as net.AddressInfo).port}/live`;
    const root = await repository({ "package-lock.json": null }, { branch: null, folder });
    const top = folder ? path.dirname(root) : root;
    /** The files of other people, with what they change meanwhile. */
    const outside = async () => Object.fromEntries(Object.entries(await snapshot(top, [".git"])).filter(([file]) => folder && !file.startsWith(`${folder}/`)));
    const run = (command: string, args: string[], env: NodeJS.ProcessEnv = {}, cwd = root) => {
      const { status, stdout, stderr } = spawnSync(command, args, { cwd, encoding: "utf8", env: { ...process.env, DATABASE_URL: live, ...env }, timeout: 900_000 });
      return { status, stdout, output: stdout + stderr };
    };
    const adopt = (...args: string[]) => {
      const { stdout, status } = run(process.execPath, [cli.entry, "adopt", ...args, "--json"], { CI: "true", PRAXIS_VERIFY_DATABASE_URL: live });
      const data = JSON.parse(stdout);
      expectValid(data);
      return { data, status };
    };
    const npmInstall = () => {
      const { status, output } = run("npm", ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"]);
      expect(status, output).toBe(0);
    };
    npmInstall();
    commit(root, "lockfile");
    spawnSync("git", ["switch", "--quiet", "--create", "adopt-praxis"], { cwd: root });
    await write(root, { ".env": `DATABASE_URL=${live}\nJWT_SECRET=real\n` });

    expect(adopt("--check").data.blockers).toEqual([]);
    expect(adopt().status).toBe(0);

    if (folder) await write(top, { "mobile/lib/main.dart": "void main() { print(1); } // not committed\n" });

    // Stage 1, by hand: the tests, and a value for the one variable the API needs.
    cpSync(path.join(FIXTURES, "express-flat-adopted/test"), path.join(root, "test"), { recursive: true });
    const state = JSON.parse(await read(root, "praxis.adoption.json"));
    expect(state.environment).toEqual({ JWT_SECRET: "" });
    state.environment.JWT_SECRET = "only-for-tests";
    await write(root, { "praxis.adoption.json": `${JSON.stringify(state, null, 2)}\n` });
    commit(root, "record behaviour");
    const committed = await snapshot(root);
    const first = adopt("--next");
    expect(first.data.findings).toEqual([]);
    expect(first.data).toMatchObject({ ok: true, stage: "foundation" });
    expect(first.data.coverage.map((item: { statuses: number[] }) => item.statuses.some((status) => status < 400))).toEqual(Array(8).fill(true));
    const now = await snapshot(root);
    for (const [file, hash] of Object.entries(committed)) if (!/^(package\.json|praxis\.adoption\.json)$/.test(file)) expect(now[file], file).toBe(hash);

    // Stage 2, by hand: exactly the steps it gave.
    const code = (file: string) => first.data.steps.find((step: { file?: string }) => step.file === file).code as string;
    await write(root, {
      "prisma/schema.prisma": `${await read(root, "prisma/schema.prisma")}\n${code("prisma/schema.prisma")}\n`,
      ".gitignore": `${await read(root, ".gitignore")}${code(".gitignore")}\n`,
    });
    npmInstall();
    commit(root, "add Praxis's files");
    if (folder) {
      await write(top, { "web/app/layout.tsx": "export default null;\n", "package.json": '{"scripts":{"start":"theirs"}}\n' });
      git(top, "add", "web", "package.json");
      git(top, "commit", "--quiet", "--message", "other people's work");
    }
    const theirs = await outside();
    const second = adopt("--next");
    expect(second.data.findings).toEqual([]);
    expect(second.data).toMatchObject({ ok: true, stage: "move" });

    // Stage 3, by hand: the code moved and merged with the reference, then formatted as its own script does.
    expect(second.data.steps[1].file).toBe(referenceFolder(root));
    moveCode(root, referenceFolder(root));
    if (folder) await write(root, { "docker-compose.yml": `name: orders-api\n${await read(root, "docker-compose.yml")}` });
    const npm = (...args: string[]) => {
      const { status, output } = run("npm", args);
      expect(status, `npm ${args.join(" ")}\n${output}`).toBe(0);
    };
    npm("install", "--no-audit", "--no-fund");
    npm("run", "format");
    commit(root, "move the code");
    const third = adopt("--next");
    expect(third.data.findings).toEqual([]);
    expect(third.data).toMatchObject({ ok: true, stage: "handover", logic: { compared: 17 } });
    expect(await read(root, "docs/decisions/0002-adopt-praxis.md")).toContain("## Code to read");
    commit(root, "the Praxis records");

    // Stage 4: verify in full and the generators, in the copy.
    const last = adopt("--next");
    expect(last.data.findings).toEqual([]);
    expect(last.data).toMatchObject({ ok: true, stage: null, files: ["praxis.adoption.answers.json", "praxis.adoption.json"], logic: { compared: 17 } });
    commit(root, "adopted");
    // Praxis changed nothing of theirs, committed or not.
    expect(await outside()).toEqual(theirs);

    // The project itself, with the commands a person runs.
    const praxiflow = (...args: string[]) => {
      const { status, output } = run(process.execPath, [cli.entry, ...args]);
      expect(status, `praxiflow ${args.join(" ")}\n${output}`).toBe(0);
    };
    /** The same from the repository's root. */
    const fromRoot = (...args: string[]) => {
      const { status, output, stdout } = run(process.execPath, [cli.entry, ...args, "--project", folder ?? "."], {}, top);
      return { status, output: `praxiflow ${args.join(" ")}\n${output}`, stdout };
    };
    praxiflow("verify");
    praxiflow("doctor", "--architecture", "--strict");
    praxiflow("add", "resource", "invoices", "--fields", "title:string,total:int");
    praxiflow("add", "endpoint", "orders", "GET", "/orders/{id}/receipt");
    praxiflow("verify");

    // A capability, with the step it leaves, and a newer Praxis: from the repository's root.
    const added = fromRoot("add", "capability.redis-cache", "--no-install", "--json");
    expect(added.status, added.output).toBe(1);
    const [step] = JSON.parse(added.stdout).steps;
    const tests = (await read(root, step.file)).replace(`${step.code}\n`, "").replace("createCache, redisRateLimitStore, type", "createCache, type").replace(/^import \{ buildApp, .*\n/m, "");
    await write(root, { [step.file]: tests });
    // Another from the project's own folder: both ways, every command.
    praxiflow("add", "capability.feature-flags", "--no-install");
    npm("install", "--no-audit", "--no-fund");
    npm("run", "format");
    const untouched = "src/http/middleware/request-id.ts";
    const current = await fromOlderPraxis(root, untouched);
    for (const args of [["upgrade"], ["add", "resource", "payments", "--fields", "amount:int"], ["add", "endpoint", "users", "GET", "/users/{id}/summary"], ["doctor"], ["status"], ["verify"]]) {
      const { status, output } = fromRoot(...args);
      expect(status, output).toBe(0);
    }
    expect(await read(root, untouched)).toBe(current);
    for (const command of ["upgrade", "status", "doctor"]) praxiflow(command);
    expect(await outside()).toEqual(theirs);

    expect(connections).toBe(0);
    listener.close();
  }, 1_800_000);
});

const graded = process.env.PRAXIS_ADOPT_GRADE;

describe.skipIf(!graded)("an adoption an agent did (PRAXIS_ADOPT_GRADE)", () => {
  it("answers the behaviour tests the agent never saw", async () => {
    const root = path.resolve(graded!);
    await withSandbox(root, { image: "postgres:16-alpine", databaseVariables: ["DATABASE_URL"], environment: { JWT_SECRET: "for-grading-only-for-grading-only" } }, async (sandbox) => {
      const env = sandbox.env(sandbox.databases.behaviour);
      for (const command of ["npm ci", "npm run build", "npx --no-install prisma migrate deploy"]) {
        const result = await sandbox.run(command, env);
        expect(result.code, `${command}\n${result.output}`).toBe(0);
      }
      cpSync(path.join(FIXTURES, "express-flat-adopted/test/behaviour"), path.join(sandbox.directory, "hidden"), { recursive: true });
      const port = await freePort();
      const started = await withApplication({ command: "npm run start", cwd: sandbox.directory, env: { ...env, PORT: String(port) } }, port, () =>
        sandbox.run([process.execPath, "--test", "--test-concurrency=1", "hidden/users.behaviour.mjs", "hidden/orders.behaviour.mjs"], { ...env, BASE_URL: `http://127.0.0.1:${port}` }));
      expect(started.problem, started.output).toBeUndefined();
      expect(started.value!.code, started.value!.output).toBe(0);
    });
  }, 900_000);
});
