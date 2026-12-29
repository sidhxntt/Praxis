import { spawnSync } from "node:child_process";
import { cpSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildCli } from "../helpers/builtCli";
import { cleanupScratch, commit, expectValid, FIXTURES, read, repository, snapshot, write } from "./helpers";

/*
 * Stages 1 and 2 on the flat Express API with everything real: npm, Prisma,
 * PostgreSQL in Docker, Jest and the application. The agent's work is done by
 * hand (fixtures/express-flat-adopted), so no model is needed. The project's
 * .env names a listener that fails the test on any connection.
 *
 * Needs Docker and the network, so it runs only with PRAXIS_ADOPT_E2E=1. Set
 * PRAXIS_TEST_CLI_ENTRY to the dist/index.js of an unpacked npm package to
 * try that instead of this source.
 */
const enabled = process.env.PRAXIS_ADOPT_E2E === "1";

afterAll(cleanupScratch);

describe.skipIf(!enabled)("adopting the flat Express API, stages 1 and 2 (PRAXIS_ADOPT_E2E=1)", () => {
  it("records its behaviour and adds Praxis's files without changing it", async () => {
    const cli = buildCli();
    let connections = 0;
    const listener = net.createServer((socket) => { connections += 1; socket.destroy(); });
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
    const live = `postgresql://app:sekrit@127.0.0.1:${(listener.address() as net.AddressInfo).port}/live`;
    const root = await repository({ "package-lock.json": null }, { branch: null });
    const run = (command: string, args: string[]) => {
      const { status, stdout, stderr } = spawnSync(command, args, { cwd: root, encoding: "utf8", env: { ...process.env, DATABASE_URL: live }, timeout: 900_000 });
      return { status, stdout, output: stdout + stderr };
    };
    const adopt = (...args: string[]) => {
      const { stdout, status } = run(process.execPath, [cli.entry, "adopt", ...args, "--json"]);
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
    const second = adopt("--next");
    expect(second.data.findings).toEqual([]);
    expect(second.data).toMatchObject({ ok: true, stage: "move" });

    expect(connections).toBe(0);
    listener.close();
  }, 1_800_000);
});
