import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { detect } from "../../../../src/adopt/detect";
import { handOver, writeReference } from "../../../../src/adopt/handover";
import { EXPRESS_WEB } from "../../../../src/adopt/stacks/express-web/index";
import type { ExpressWebDetected } from "../../../../src/adopt/stacks/express-web/detect";
import type { ExpressWebState } from "../../../../src/adopt/stacks/express-web/state";
import { asConfigV4 } from "../../../../src/config/resolver";
import { prepareConfig } from "../../../../src/cli/project";
import { praxisVersion } from "../../../../src/config/record";
import { validateConfig } from "../../../../src/config/schema";
import { addModule } from "../../../../src/lifecycle/add";
import { parseYaml } from "../../../../src/lifecycle/client/yaml";
import { runDoctor } from "../../../../src/lifecycle/doctor";
import { runSync } from "../../../../src/lifecycle/sync";
import { runUpgrade } from "../../../../src/lifecycle/upgrade";
import { loadGeneratorProject } from "../../../../src/generators/project";
import { cleanupScratch, git, read, snapshot, write } from "../../helpers";
import { adoptShop, splitPackage } from "./handAdopted";
import { onePackage, shop } from "./helpers";

/*
 * What the agent copies from, and the Praxis project that comes out of it,
 * without installing anything. e2e.test.ts does the same with everything real.
 */

afterAll(cleanupScratch);

type Kind = "apart" | "workspace" | "one-package";
const repositoryOf = (kind: Kind, folder?: string) => (kind === "one-package" ? onePackage() : shop({}, { workspace: kind === "workspace", folder }));

/** The state stage 2 leaves, without running it. */
async function begun(root: string): Promise<{ state: ExpressWebState; detected: ExpressWebDetected }> {
  const detected = (await detect(root)).detected as ExpressWebDetected;
  const { config } = await prepareConfig(EXPRESS_WEB.propose(detected));
  const start = EXPRESS_WEB.begin(detected, asConfigV4(config), git(root, "rev-parse", "HEAD").trim(), praxisVersion()) as ExpressWebState;
  const plan = await EXPRESS_WEB.plan(root, validateConfig(start.config), detected, start);
  await write(root, Object.fromEntries([...plan.files].map(([file, { contents }]) => [file, contents.toString("utf8")])));
  const schema = `${detected.backend ? "server/" : ""}prisma/schema.prisma`;
  await write(root, { [schema]: `${await read(root, schema)}\n${plan.schema}\n` });
  return { detected, state: { ...start, stage: "move", foundation: [...plan.files.keys()], exclude: EXPRESS_WEB.exclude(detected, plan.tree) } };
}

describe("the reference folder", () => {
  it.each<Kind>(["apart", "workspace", "one-package"])("has the backend and the root of a project without Praxis's frontend: %s", async (kind) => {
    const root = await repositoryOf(kind);
    const { state } = await begun(root);
    const reference = await writeReference(root, state);
    const files = Object.keys(await snapshot(reference));
    expect(files.filter((file) => /^(frontend|e2e|\.claude|\.github|docs\/agents)\/|^\.npmrc$/.test(file))).toEqual([]);
    expect(files).toEqual(expect.arrayContaining(["backend/src/app.ts", "backend/src/modules/examples/routes.ts", "backend/test/support/app.ts", "backend/Dockerfile", "docker-compose.yml", "AGENTS.md", "for-the-repository-root/.github/workflows/backend.yml", "for-the-repository-root/.github/dependabot.yml"]));
    expect(files).not.toContain("backend/docker-compose.yml");
    expect(files.includes("package.json")).toBe(kind !== "apart");

    const compose = parseYaml(await read(reference, "docker-compose.yml")) as Record<string, any>;
    expect(Object.keys(compose.services)).toEqual(["migrate", "api", "postgres"]);
    expect(compose.services.api.build).toEqual(kind === "apart" ? { context: "./backend" } : { context: ".", dockerfile: "backend/Dockerfile" });
    // An image of a folder that is installed by itself is built from that folder, as it was.
    expect((await read(reference, "backend/Dockerfile")).includes("COPY frontend/package.json")).toBe(kind !== "apart");
    expect(files.includes("backend/.dockerignore")).toBe(kind === "apart");
    expect(files.includes(".dockerignore")).toBe(kind !== "apart");
    if (kind !== "apart") expect(Object.keys(JSON.parse(await read(reference, "package.json")).scripts)).not.toEqual(expect.arrayContaining(["e2e"]));

    const workflow = parseYaml(await read(reference, "for-the-repository-root/.github/workflows/backend.yml")) as Record<string, any>;
    expect(Object.keys(workflow.jobs)).toEqual(["check", "sast", "image"]);
    if (kind === "apart") {
      expect(workflow.on.pull_request.paths).toEqual(["backend/**", "frontend/**", ".github/workflows/backend.yml"]);
      expect(workflow.jobs.check.steps.filter((step: Record<string, string>) => step["working-directory"] === "frontend").map((step: Record<string, string>) => step.run)).toEqual(["npm ci", "npm run build"]);
    }
  }, 120_000);

  it("builds the site in CI with the command it has, or not at all", async () => {
    const root = await repositoryOf("apart");
    const { state } = await begun(root);
    const runs = async (build: string | null) => {
      const reference = await writeReference(root, { ...state, frontend: { ...state.frontend, build } });
      const workflow = parseYaml(await read(reference, "for-the-repository-root/.github/workflows/backend.yml")) as Record<string, any>;
      return workflow.jobs.check.steps.filter((step: Record<string, string>) => step["working-directory"] === "frontend").map((step: Record<string, string>) => step.run);
    };
    expect(await runs("npm run build:site")).toEqual(["npm ci", "npm run build:site"]);
    expect(await runs(null)).toEqual(["npm ci"]);
  }, 120_000);

  it("names the project's folder in a larger repository", async () => {
    const root = await repositoryOf("apart", "apps/shop");
    const reference = await writeReference(root, (await begun(root)).state);
    const workflow = parseYaml(await read(reference, "for-the-repository-root/.github/workflows/apps-shop-backend.yml")) as Record<string, any>;
    expect(workflow.defaults.run["working-directory"]).toBe("apps/shop/backend");
    expect(workflow.on.push.paths).toContain("apps/shop/frontend/**");
  }, 120_000);
});

describe("the project it becomes", () => {
  it.each<Kind>(["apart", "workspace", "one-package"])("is one that every Praxis command works on: %s", async (kind) => {
    const root = await repositoryOf(kind);
    const { state } = await begun(root);
    (kind === "one-package" ? splitPackage : adoptShop)(root, await writeReference(root, state));
    const records = [...(await handOver(root, state)).keys()];
    expect(records.filter((file) => /^(frontend|e2e|\.claude|\.github)\//.test(file))).toEqual([]);
    expect(records).toEqual(expect.arrayContaining(["AGENTS.md", "CLAUDE.md", ".mcp.json", "praxis.config.json", "praxis.architecture.json"]));
    expect(JSON.parse(await read(root, "praxis.architecture.json"))).toMatchObject({ root: "backend", frontend: "frontend", apiPrefix: "/api", features: ["auth", "orders", "users"] });

    // The agent files speak of nothing that is not there.
    const agents = `${await read(root, "AGENTS.md")}${await read(root, "CLAUDE.md")}`;
    expect(agents).toContain("Frontend: in `frontend/`");
    expect(agents).not.toMatch(/\.claude\/skills|DESIGN\.md|landing page/);

    // Nor does the first record say that somebody chose all this, or that the API has no sign-in.
    const first = await read(root, "docs/decisions/0001-architecture.md");
    expect(first).toContain("| No Praxis module for signing in | A sign-in the project has is its own code");
    expect(first).toContain("| What the project had when it was adopted (`backend.stack` in `praxis.config.json`) |");
    expect(first).not.toMatch(/No authentication|at generation/);

    const problems = async () => (await runDoctor({ cwd: root, architecture: true })).findings.filter((item) => item.severity !== "info");
    expect(await problems()).toEqual([]);
    expect((await runSync({ cwd: root, dryRun: true })).files.filter((file) => file.action !== "unchanged")).toEqual([]);
    expect(await runUpgrade({ cwd: root, dryRun: true })).toMatchObject({ status: "up-to-date", applied: [] });
    expect((await loadGeneratorProject(root, "endpoint")).features).toEqual(["auth", "orders", "users"]);

    // A capability is installed where the lockfile is.
    const installs: string[] = [];
    const added = await addModule("capability.feature-flags", { cwd: root, runCommand: async (command, args, cwd) => { installs.push(`${path.relative(root, cwd) || "."}: ${[command, ...args].join(" ")}`); } });
    expect(added.status).toBe("added");
    expect(installs).toEqual(kind === "apart" ? ["backend: npm install", "frontend: npm install"] : [".: npm install"]);
    expect(existsSync(path.join(root, "backend/src/platform/feature-flags.ts")) || added.changes.length > 0).toBe(true);
    // The README of the backend is the project's own, so what the capability would say there is a note.
    expect((await problems()).filter((item) => item.severity === "error")).toEqual([]);
  }, 240_000);
});
