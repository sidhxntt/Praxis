import { spawnSync } from "node:child_process";
import { cpSync, existsSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { referenceFolder } from "../../../../src/adopt/handover";
import { buildCli } from "../../../helpers/builtCli";
import { cleanupScratch, commit, expectValid, FIXTURES as SHARED, git, read, snapshot, write } from "../../helpers";
import { adoptShop, splitPackage } from "./handAdopted";
import { onePackage, shop } from "./helpers";

/*
 * A whole adoption of the shop with everything real: npm, Vite, Prisma,
 * PostgreSQL and Compose in Docker, and the application. Once with the API
 * and the site in a folder each, beside a phone app that stays as it is, once
 * in one package, where Express serves the site, and once as a workspace with
 * one lockfile. The agent's work is done by hand (handAdopted.ts). A .env names a listener that fails the test
 * on any connection.
 *
 * Needs Docker and the network, so it runs only with PRAXIS_ADOPT_E2E=1.
 */
const enabled = process.env.PRAXIS_ADOPT_E2E === "1";

afterAll(cleanupScratch);

const PAGES = `import assert from "node:assert/strict";
import { test } from "node:test";
import { send } from "./client.mjs";

test("the site is served by the API, on each of its pages", async () => {
  for (const page of ["/", "/login"]) {
    const { status, headers, body } = await send("GET", page);
    assert.deepEqual([status, headers.get("content-type")], [200, "text/html; charset=utf-8"]);
    const script = /src="(\\/assets\\/[^"]+\\.js)"/.exec(body)[1];
    const asset = await send("GET", script);
    assert.equal(asset.status, 200);
    assert.match(asset.body, /Your orders/);
  }
});
`;

describe.skipIf(!enabled)("adopting an Express backend and its frontend together (PRAXIS_ADOPT_E2E=1)", () => {
  it.each(["two folders", "one package", "a workspace"])("ends as a Praxis project with the same API and the same site: %s", async (kind) => {
    const split = kind === "one package";
    const workspace = kind === "a workspace";
    const cli = buildCli();
    let connections = 0;
    const listener = net.createServer((socket) => { connections += 1; socket.destroy(); });
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
    const live = `postgresql://app:sekrit@127.0.0.1:${(listener.address() as net.AddressInfo).port}/live`;
    const locks = split || workspace ? [""] : ["server", "web"];
    const without = Object.fromEntries(locks.map((folder) => [path.posix.join(folder, "package-lock.json"), null]));
    const root = split ? await onePackage(without, { branch: null }) : await shop({ ...without, "mobile/pubspec.yaml": "name: orders_app\n", ...(workspace ? { "server/package.json": (await read(path.join(SHARED, "express-flat"), "package.json")).replace("node_modules/jest", "../node_modules/jest") } : {}) }, { branch: null, workspace });
    const run = (command: string, args: string[], env: NodeJS.ProcessEnv = {}, cwd = root) => {
      const { status, stdout, stderr } = spawnSync(command, args, { cwd, encoding: "utf8", env: { ...process.env, DATABASE_URL: live, ...env }, timeout: 900_000, maxBuffer: 64 * 1024 * 1024 });
      return { status, stdout, output: stdout + stderr };
    };
    const adopt = (...args: string[]) => {
      const { stdout, status, output } = run(process.execPath, [cli.entry, "adopt", ...args, "--json"], { CI: "true", PRAXIS_VERIFY_DATABASE_URL: live });
      expect(stdout, output).toMatch(/^\{/);
      const data = JSON.parse(stdout);
      expectValid(data);
      expect(data.error).toBeUndefined();
      return { data, status };
    };
    const npm = (folder: string, ...args: string[]) => {
      const { status, output } = run("npm", args, {}, path.join(root, folder));
      expect(status, `npm ${args.join(" ")} in ${folder || "the root"}\n${output}`).toBe(0);
    };
    const lock = (folder: string) => npm(folder, "install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund");
    for (const folder of locks) lock(folder);
    commit(root, "lockfiles");
    git(root, "switch", "--quiet", "--create", "adopt-praxis");
    const backend = split ? "" : "server/";
    await write(root, { [`${backend}.env`]: `DATABASE_URL=${live}\nJWT_SECRET=real\n` });

    // The phone app is another project, so the two are adopted together only when asked for.
    const asked = !split && !workspace;
    if (asked) {
      const { data } = adopt("--check");
      expect(data.blockers.map((blocker: { code: string }) => blocker.code)).toEqual(["several-applications"]);
      // verify names its containers after the project: a name of its own, for whoever adopts the flat API at the same time.
      await write(path.dirname(root), { "adopt.json": JSON.stringify({ ...JSON.parse(/here: (\{.*\})$/.exec(data.notes[0])![1]), name: "shop-and-site" }) });
    }
    const started = adopt(...(!asked ? [] : ["--config", path.join(path.dirname(root), "adopt.json")]));
    expect(started.data.blockers).toEqual([]);
    expect(started.status).toBe(0);

    // Stage 1, by hand: the tests, and values for what the two need.
    cpSync(path.join(SHARED, "express-flat-adopted/test"), path.join(root, "test"), { recursive: true });
    if (split) await write(root, { "test/behaviour/site.behaviour.mjs": PAGES });
    const state = JSON.parse(await read(root, "praxis.adoption.json"));
    expect(state).toMatchObject({ apiPrefix: "/api", environment: { JWT_SECRET: "" }, frontend: { environment: { VITE_API_URL: "" }, output: split ? "dist/client" : "dist" } });
    state.environment.JWT_SECRET = "only-for-tests";
    if (split) state.routes.push({ method: "GET", path: "/assets/*file" });
    state.frontend.environment.VITE_API_URL = "https://api.example.com";
    await write(root, { "praxis.adoption.json": `${JSON.stringify(state, null, 2)}\n` });
    commit(root, "record behaviour");
    const site = split ? "client" : "web";
    const files = async (folder: string) => Object.fromEntries(Object.entries(await snapshot(path.join(root, folder), ["node_modules", "dist"])).filter(([file]) => !/README|package|vite\.config/.test(file)));
    const old = await files(site);
    const first = adopt("--next");
    expect(first.data.findings).toEqual([]);
    expect(first.data).toMatchObject({ ok: true, stage: "foundation" });
    const { frontend } = JSON.parse(await read(root, "praxis.adoption.answers.json"));
    expect(frontend.exact).toBe(true);
    expect(Object.keys(frontend.files).map((file) => file.replace(/-[\w-]{8}\./, "-*."))).toEqual(expect.arrayContaining(["index.html", "robots.txt", "assets/index-*.js", "assets/index-*.css"]));

    // Stage 2, by hand: exactly the steps it gave.
    const code = (file: string) => first.data.steps.find((step: { file?: string }) => step.file === file).code as string;
    const ignore = `${backend}.gitignore`;
    await write(root, {
      [`${backend}prisma/schema.prisma`]: `${await read(root, `${backend}prisma/schema.prisma`)}\n${code(`${backend}prisma/schema.prisma`)}\n`,
      [ignore]: `${existsSync(path.join(root, ignore)) ? await read(root, ignore) : ""}${code(ignore)}\n`,
    });
    lock(split || workspace ? "" : "server");
    commit(root, "add Praxis's files");
    const second = adopt("--next");
    expect(second.data.findings).toEqual([]);
    expect(second.data).toMatchObject({ ok: true, stage: "move" });

    // Stage 3, by hand: the folders, the backend's code, and nothing of the site.
    expect(second.data.steps[1].file).toBe(referenceFolder(root));
    (split ? splitPackage : adoptShop)(root, referenceFolder(root));
    const installs = split || workspace ? [""] : ["backend", "frontend"];
    for (const folder of installs) npm(folder, "install", "--no-audit", "--no-fund");
    npm("backend", "run", "format");
    commit(root, "move the code");
    expect(await files("frontend")).toEqual(old);
    const third = adopt("--next");
    expect(third.data.findings).toEqual([]);
    expect(third.data).toMatchObject({ ok: true, stage: "handover", detected: { backend: "backend", install: split || workspace ? "workspace" : "apart", frontend: { folder: "frontend" } } });
    // The list of code to read is about the backend, wherever it was.
    expect(JSON.stringify(third.data.logic)).not.toMatch(/"(web|client|frontend)\//);
    const record = await read(root, "docs/decisions/0002-adopt-praxis.md");
    expect(record).toContain("The frontend is the project's own. Its code did not change");
    expect(record).toContain("Its pages (`/`, `/login`) and its requests (`GET /api/orders`");
    expect(await read(root, "AGENTS.md")).not.toMatch(/web-design|landing page/);
    commit(root, "the Praxis records");

    // Stage 4: verify in full and the generators, in the copy.
    const last = adopt("--next");
    expect(last.data.findings).toEqual([]);
    expect(last.data).toMatchObject({ ok: true, stage: null, files: ["praxis.adoption.answers.json", "praxis.adoption.json"] });
    commit(root, "adopted");
    if (!split) expect(await read(root, "mobile/pubspec.yaml")).toBe("name: orders_app\n");

    // The project itself, with the commands a person runs.
    const praxiflow = (...args: string[]) => {
      const { status, output } = run(process.execPath, [cli.entry, ...args]);
      expect(status, `praxiflow ${args.join(" ")}\n${output}`).toBe(0);
      return output;
    };
    praxiflow("verify", "--fast");
    praxiflow("doctor", "--architecture", "--strict");
    praxiflow("add", "resource", "invoices", "--fields", "title:string,total:int");
    praxiflow("add", "endpoint", "orders", "GET", "/orders/{id}/receipt");
    // A capability, which installs where the lockfile is.
    praxiflow("add", "capability.feature-flags");
    npm("backend", "run", "format");
    praxiflow("verify");
    for (const command of ["upgrade", "sync", "status", "doctor"]) praxiflow(command);
    expect(existsSync(path.join(root, "package-lock.json"))).toBe(split || workspace);
    expect(await files("frontend")).toEqual(old);

    expect(connections).toBe(0);
    listener.close();
  }, 2_400_000);
});
