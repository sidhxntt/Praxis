import { rename } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { detect } from "../../src/adopt/detect";
import { referenceFolder } from "../../src/adopt/handover";
import { repositoryFiles } from "../../src/adopt/stacks/express/index";
import { planFoundation } from "../../src/adopt/stacks/express/foundation";
import { handoverSteps, moveSteps } from "../../src/adopt/stacks/express/steps";
import { validateConfig } from "../../src/config/schema";
import { addModule } from "../../src/lifecycle/add";
import { parseYaml } from "../../src/lifecycle/client/yaml";
import { runDoctor } from "../../src/lifecycle/doctor";
import { runSync } from "../../src/lifecycle/sync";
import { runUpgrade } from "../../src/lifecycle/upgrade";
import { adoptedByHand } from "./handAdopted";
import { adopt, cleanupScratch, commit, git, manifest, read, repository, snapshot, write } from "./helpers";

/*
 * A backend that is one folder of its repository, beside other people's
 * folders (docs/superpowers/specs/2026-12-29-adopt-backend-in-a-folder.md).
 * e2e.test.ts adopts one with everything real.
 */

afterAll(cleanupScratch);

const codes = (data: { blockers: Array<{ code: string }> }) => data.blockers.map((blocker) => blocker.code);
const inFolder = (changes: Record<string, string | null> = {}, others: Record<string, string | null> = {}, folder = "server") => repository(changes, { folder, others });

describe("praxiflow adopt --check on a folder", () => {
  it("can adopt it, names the files outside that build it, and writes nothing", async () => {
    const root = await inFolder();
    const top = path.dirname(root);
    const before = await snapshot(top);
    const { data, exitCode } = await adopt(root, "--check");
    expect({ exitCode, blockers: data.blockers, notes: data.notes }).toEqual({ exitCode: 0, blockers: [], notes: [] });
    expect(data.detected).toMatchObject({ folder: "server", name: "orders-api", app: { entry: "src/index.ts" } });
    expect(data.detected.deployment).toEqual(["Dockerfile", "docker-compose.yml", "../.github/workflows/deploy.yml", "../Makefile"]);
    expect(data.detected.routes).toHaveLength(8);
    expect(data.changes.files).toContain("src/platform/database.ts");
    expect(await snapshot(top)).toEqual(before);
    expect((await adopt(await repository(), "--check")).data.detected.folder).toBeNull();
  });

  it("is named when the command runs at the repository's root", async () => {
    const root = await inFolder();
    const { data } = await adopt(path.dirname(root), "--check");
    expect(data.blockers).toEqual([{
      code: "several-applications",
      message: "The Express application is in server. Praxis adopts one application, in the folder it is in; the other folders stay as they are.",
      fix: "Give its folder: praxiflow adopt --check --project server.",
    }]);
    const two = await inFolder({}, { "apps/billing/package.json": await manifest({}) });
    const { blockers } = (await adopt(path.dirname(two), "--check")).data;
    expect(blockers[0].message).toMatch(/^There are Express applications in apps\/billing, server\./);
    expect(blockers[0].fix).toContain("--project apps/billing, or praxiflow adopt --check --project server");
    // An adopted one is not offered again.
    await write(two, { "praxis.config.json": "{}\n" });
    expect((await adopt(path.dirname(two), "--check")).data.blockers[0].fix).toBe("Give its folder: praxiflow adopt --check --project apps/billing.");
  });

  it("minds only its own uncommitted changes", async () => {
    const root = await inFolder();
    const top = path.dirname(root);
    await write(top, { "web/app/page.tsx": "export {};\n", "mobile/lib/new.dart": "// new\n" });
    const { data } = await adopt(root, "--check");
    expect(data.ok).toBe(true);
    expect(data.notes).toEqual([expect.stringMatching(/^2 files have uncommitted changes outside server\/\. .*git add server\//)]);
    await write(root, { "src/new.ts": "export {};\n" });
    git(top, "mv", "server/README.md", "NOTES.md");
    const dirty = (await adopt(root, "--check")).data;
    expect(codes(dirty)).toEqual(["dirty-tree"]);
    expect(dirty.blockers[0].message).toContain("README.md -> ../NOTES.md, src/new.ts.");
    await write(root, { "src/two words.ts": "export {};\n" });
    expect((await adopt(root, "--check")).data.blockers[0].message).toContain("src/two words.ts");
    // Nothing committed in apps/: Git lists only that folder.
    await write(top, { "apps/api/package.json": await manifest({}) });
    expect((await adopt(path.join(top, "apps/api"), "--check")).data.blockers.at(-1)).toMatchObject({ code: "dirty-tree", message: expect.stringContaining("../apps/") });
  });

  it.each<[string, Record<string, string | null>, Record<string, string | null>, RegExp]>([
    ["workspace", {}, { "package.json": '{"workspaces":["web","server"]}\n' }, /member of the workspace in package\.json/],
    ["workspace", {}, { "package.json": '{"workspaces":{"packages":["*"]}}\n' }, /at the repository's root/],
    ["workspace", {}, { "pnpm-workspace.yaml": "packages:\n  - 'web'\n  - './serv*'\n" }, /pnpm-workspace\.yaml/],
    ["outside-code", { "src/shared.ts": '\nexport { price } from "../../shared/price.js";\n' }, { "shared/price.ts": "export const price = 1;\n" }, /\.\.\/\.\.\/shared\/price\.js \(src\/shared\.ts:2\)/],
    ["outside-code", { "tsconfig.json": '{\n  "extends": "../tsconfig.base.json"\n}\n' }, {}, /\.\.\/tsconfig\.base\.json \(tsconfig\.json:2\)/],
    ["already-praxis", {}, { "praxis.config.json": "{}\n" }, /part of the Praxis project at the repository's root/],
  ])("refuses it: %s", async (code, changes, others, message) => {
    const root = await inFolder(changes, others);
    const { data, exitCode } = await adopt(root, "--check");
    expect({ exitCode, codes: codes(data) }).toEqual({ exitCode: 1, codes: [code] });
    expect(data.blockers[0].message).toMatch(message);
    expect(data.blockers[0].fix).not.toBe("");
  });

  it("refuses a package it takes from beside it, and nothing about a workspace of others", async () => {
    const root = await inFolder({ "package.json": await manifest({ "@shop/shared": "file:../shared" }) }, { "package.json": '{"workspaces":["web","packages/*","!server"]}\n' });
    const { data } = await adopt(root, "--check");
    expect(codes(data)).toEqual(["outside-code"]);
    expect(data.blockers[0].message).toContain("@shop/shared file:../shared (package.json:");
  });

  it("finds a workspace above a folder two levels down", async () => {
    const root = await inFolder({}, { "apps/package.json": '{"workspaces":["api"]}\n' }, "apps/api");
    const { data } = await adopt(root, "--check");
    expect(data.blockers).toMatchObject([{ code: "workspace", message: expect.stringMatching(/^apps\/api\/ is a member of the workspace in apps\/package\.json, .* in apps\/\./) }]);
  });

  it("notes another project of the repository with the same name", async () => {
    const { data } = await adopt(await inFolder({}, { "billing/praxis.config.json": '{"name":"orders-api"}\n' }), "--check");
    expect(data.ok).toBe(true);
    expect(data.notes.join()).toContain("The Praxis project in billing is called orders-api too");
  });
});

describe("the stages in a folder", () => {
  it("start with where to work, and compare the folder with the start commit, whoever else commits", async () => {
    const root = await inFolder();
    const top = path.dirname(root);
    const { data } = await adopt(root);
    expect(data.steps[0].do).toContain("the folder server/ of its repository");
    const state = JSON.parse(await read(root, "praxis.adoption.json"));
    expect(state.folder).toBe("server");

    // Someone changes a file with the same name elsewhere; the project's own changes are found by their own paths.
    await write(top, { "package.json": '{"scripts":{"start":"theirs"}}\n', "prisma/migrations/1/migration.sql": "SELECT 1;\n" });
    commit(top, "other people's work");
    Object.assign(state, { stage: "foundation", behaviour: {}, foundation: [] });
    await write(root, { "praxis.adoption.json": `${JSON.stringify(state, null, 2)}\n`, "prisma/migrations/20250310091500_init/migration.sql": "SELECT 1;\n", "package.json": await manifest({}, { scripts: { start: "node other.js" } }) });
    commit(root, "wrong changes");
    const next = await adopt(root, "--next");
    expect(next.data.blockers).toEqual([]);
    expect(next.data.findings.map((finding: { rule: string; file: string }) => [finding.rule, finding.file])).toEqual([
      // This test skips stage 1, which records the answers.
      ["adopt/answers-changed", "praxis.adoption.answers.json"],
      ["adopt/entry-changed", "package.json"],
      ["adopt/migration-changed", "prisma/migrations/20250310091500_init/migration.sql"],
    ]);

    await rename(root, path.join(top, "api"));
    commit(top, "moved");
    expect((await adopt(path.join(top, "api"), "--next")).data.blockers).toMatchObject([{ code: "folder-moved", message: expect.stringContaining("started in server/ and the project is now in api/") }]);
    await rename(path.join(top, "api"), root);
  }, 60_000);

  it("give a Praxis project that asks for nothing outside the folder", async () => {
    const { root, state, records } = await adoptedByHand("server");
    expect(state.exclude).toEqual(["prisma/migrations/20261221000000_idempotency_keys/", ".github/", ".gitleaks.toml", ".npmrc"]);
    expect(records.filter((file) => /^\.github|gitleaks/.test(file))).toEqual([]);
    expect(records).toEqual(expect.arrayContaining(["AGENTS.md", "CLAUDE.md", ".mcp.json", "praxis.config.json"]));
    expect(JSON.parse(await read(root, "praxis.architecture.json"))).toMatchObject({ folder: "server", apiPrefix: "/api" });
    expect(await read(root, "AGENTS.md")).toContain("Run these in `server/`");
    expect(await read(root, "docs/decisions/0002-adopt-praxis.md")).toContain("The project is the folder `server/` of its repository.");

    const problems = async () => (await runDoctor({ cwd: root, architecture: true })).findings.filter((finding) => finding.severity !== "info");
    expect(await problems()).toEqual([]);
    expect((await runSync({ cwd: root, dryRun: true })).files.filter((file) => file.action !== "unchanged")).toEqual([]);
    expect(await runUpgrade({ cwd: root, dryRun: true })).toMatchObject({ status: "up-to-date", applied: [] });
    const { notes } = await addModule("capability.redis-cache", { cwd: root, install: false, dryRun: true });
    expect(notes.join("\n")).toContain(".github/workflows/ci.yml is on the exclude list");
  }, 120_000);

  it("ask the agent for four files at the repository's root, and no others", async () => {
    const root = await inFolder();
    const { detected } = await detect(root);
    const config = { schemaVersion: 4, name: "orders-api", shape: "backend", backend: { architecture: "server", stack: "express", auth: { provider: "none" } }, packageManager: "npm" };
    const plan = await planFoundation(root, validateConfig(config), detected!, { apiPrefix: "/api", folder: "server" });
    const state = { config, folder: "server", exclude: [], routes: [], apiPrefix: "/api" } as unknown as Parameters<typeof moveSteps>[0];
    const move = moveSteps(state, "/reference", detected!);
    expect(move.find((step) => step.file === "../.github/workflows/deploy.yml, ../Makefile")?.do).toContain("name its folder");
    expect(move.map((step) => step.do).join("\n")).toContain('begin it with "name: orders-api"');
    const outside = (deployment: string[]) => handoverSteps(state, [], { reference: referenceFolder(root), detected: { deployment }, foundation: plan.tree }).filter((step) => step.file?.startsWith("../"));
    const steps = outside(detected!.deployment);
    expect(steps.map((step) => step.file)).toEqual(["../.github/workflows/deploy.yml", "../.github/dependabot.yml", "../AGENTS.md and ../CLAUDE.md", "../.mcp.json"]);
    expect(steps[0].code).toMatch(/verify --fast\n {2}working-directory: server$/);
    expect(steps[2].code).toContain('pass `"project": "server"`');
    expect(JSON.parse(steps[3].code!).mcpServers.praxiflow.command).toBe("npx");
    expect(outside([])[0]).toMatchObject({ file: "../.github/workflows/server.yml", do: expect.stringContaining("for-the-repository-root/.github/workflows/server.yml") });
  }, 60_000);

  it.each(["npm", "pnpm", "yarn", "bun"])("have a CI workflow for the root that works in the folder, with %s", async (packageManager) => {
    const root = await inFolder();
    const { detected } = await detect(root);
    const config = { schemaVersion: 4, name: "orders-api", shape: "backend", backend: { architecture: "server", stack: "express", auth: { provider: "none" } }, packageManager };
    const { tree } = await planFoundation(root, validateConfig(config), detected!, { apiPrefix: "/api" });
    const files = repositoryFiles(tree, "apps/api", "trunk");
    expect([...files.keys()]).toEqual(["for-the-repository-root/.github/workflows/apps-api.yml", "for-the-repository-root/.github/dependabot.yml"]);
    const [workflow, dependabot] = [...files.values()].map((file) => parseYaml(file.contents.toString("utf8")) as Record<string, any>);
    expect(workflow).toMatchObject({
      name: "apps-api",
      on: { push: { branches: ["trunk"], paths: ["apps/api/**", ".github/workflows/apps-api.yml"] }, pull_request: { paths: ["apps/api/**", ".github/workflows/apps-api.yml"] } },
      defaults: { run: { "working-directory": "apps/api" } },
    });
    expect(Object.keys(workflow.jobs)).toEqual(["check", "sast", "image"]);
    const checkov = workflow.jobs.image.steps.find((step: { uses?: string }) => step.uses?.startsWith("bridgecrewio/checkov-action@"));
    expect(checkov.with).toMatchObject({ directory: "apps/api", config_file: "apps/api/.checkov.yaml" });
    expect(dependabot.updates.map((entry: Record<string, string>) => [entry["package-ecosystem"], entry.directory])).toEqual([[packageManager === "npm" || packageManager === "bun" ? packageManager : "npm", "/apps/api"], ["github-actions", "/"], ["docker", "/apps/api"]]);
  }, 60_000);
});
