import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { planProject } from "../../src/cli/project";
import { validateConfig } from "../../src/config/schema";
import { terminalIO } from "../../src/workflow/builder";
import { moduleSummary, PlanModel, planModel, renderPlan, renderTree } from "../../src/workflow/plan";
import { plainReporter } from "../../src/workflow/reporter";
import { renderScreen, stableOutput } from "../helpers/screen";

/*
 * The plan screen (spec 11.2): the folder tree, each module with one line,
 * implied modules with the reason, the commands that will run, and the
 * package manager with its pinned version. Snapshotted as the builder draws
 * it at a terminal and as --dry-run prints it without one (spec 11.4).
 */

let cwd: string;
beforeAll(async () => {
  cwd = await mkdtemp(path.join(os.tmpdir(), "praxis-plan-"));
});
afterAll(async () => {
  await rm(cwd, { recursive: true, force: true });
});

const WIDTH = 80;

async function planOf(record: Record<string, unknown>): Promise<PlanModel> {
  // installDependencies and initializeGit false: the commands do not depend on the machine's tools.
  const config = validateConfig({ installDependencies: false, initializeGit: false, ...record });
  return planModel(await planProject(config, { cwd }), cwd);
}

const fullstack = {
  schemaVersion: 4,
  name: "shop",
  shape: "fullstack",
  backend: {
    architecture: "server",
    stack: "express",
    auth: { provider: "jwt" },
    capabilities: { requested: ["redis-cache"] },
    deployment: ["docker"],
  },
  frontend: { framework: "next", deployment: ["docker"] },
  packageManager: "npm",
  packageManagerVersion: "11.17.0",
};

const gin = {
  schemaVersion: 4,
  name: "orders",
  shape: "backend",
  backend: {
    architecture: "server",
    stack: "gin",
    auth: { provider: "jwt" },
    capabilities: { requested: ["scheduled-jobs", "synthetic-monitoring", "autoscaling"] },
  },
};

/** The plan as the builder draws it at a terminal. */
function tty(plan: PlanModel): string {
  const output = new PassThrough();
  let raw = "";
  output.on("data", (chunk) => {
    raw += String(chunk);
  });
  terminalIO({ output, width: WIDTH }).show("Plan", renderPlan(plan, WIDTH - 4));
  return stableOutput(renderScreen(raw));
}

/** The plan as --dry-run prints it without a terminal. */
function plain(plan: PlanModel): string {
  const lines: string[] = [];
  plainReporter((line) => lines.push(line)).note(renderPlan(plan, WIDTH - 6).join("\n"), "Plan (dry run: nothing was written)");
  return stableOutput(lines.join("\n"));
}

describe("the plan", () => {
  it("full-stack Express: tree, modules, commands and the pinned package manager", async () => {
    const plan = await planOf({ ...fullstack, installDependencies: true, initializeGit: true });
    expect(plan.packageManager).toBe("npm 11.17.0 (pinned in package.json)");
    expect(plan.commands).toEqual(["npm install", "git init"]);
    expect(plan.modules.map((item) => item.id)).toEqual([
      "workspace.fullstack",
      "server.express",
      "database.postgres",
      "auth.jwt",
      "capability.redis-cache",
      "infra.compose",
      "foundation.core",
      "frontend.next",
      "styling.tailwind-shadcn",
      "foundation.design",
      "deployment.docker",
    ]);
    expect(plan.modules.find((item) => item.id === "infra.compose")?.reason).toBe("on every server backend");
    // The tree is the real one: a dry composition, nothing written.
    expect(await readdir(cwd)).toEqual([]);
    expect(tty(plan)).toMatchSnapshot("terminal");
    expect(plain(plan)).toMatchSnapshot("no terminal");
  });

  it("modules nobody asked for say what needs them", async () => {
    const plan = await planOf(gin);
    const reasons = Object.fromEntries(plan.modules.filter((item) => item.reason).map((item) => [item.id, item.reason]));
    expect(reasons).toEqual({
      "database.postgres": "on every server backend",
      "capability.redis-cache": "needed by Background jobs",
      "capability.background-jobs": "needed by Scheduled jobs",
      "capability.prometheus": "needed by Synthetic uptime checks",
      "infra.compose": "on every server backend",
      "infra.kubernetes": "needed by Autoscaling",
    });
    expect(plan.packageManager).toBe("Go modules, locked in go.sum");
    expect(plan.commands).toEqual([]);
    expect(tty(plan)).toMatchSnapshot("terminal");
    expect(plain(plan)).toMatchSnapshot("no terminal");
  });

  it("a frontend-only project", async () => {
    const plan = await planOf({
      schemaVersion: 4,
      name: "site",
      shape: "frontend",
      frontend: { framework: "vite", ui: { mode: "template", style: "omni" }, deployment: ["vercel"] },
      packageManager: "pnpm",
      packageManagerVersion: "10.12.1",
    });
    expect(plan.modules).toEqual([
      // No architecture record for a frontend-only project in this build: the agent files as in 1.x.
      { id: "foundation.core", summary: "AGENTS.md, ARCHITECTURE.md and CLAUDE.md" },
      { id: "frontend.vite", summary: "Vite (React) app" },
      { id: "styling.tailwind-shadcn", summary: "Tailwind CSS with shadcn/ui" },
      { id: "ui.omni", summary: "Omni Vision landing-page template" },
      { id: "foundation.design", summary: "Design skills, agent guides, design decisions" },
      { id: "deployment.vercel", summary: "Vercel configuration" },
    ]);
    expect(plain(plan)).toMatchSnapshot("no terminal");
  });
});

describe("the folder tree", () => {
  it("shows folders three levels deep with their file counts, joins single-folder chains and lists root files", () => {
    expect(renderTree([
      "README.md",
      "package.json",
      ".github/workflows/ci.yml",
      "backend/src/modules/auth/routes.ts",
      "backend/src/modules/auth/service.ts",
      "backend/src/server.ts",
      "backend/package.json",
      "frontend/app/page.tsx",
    ], "shop")).toEqual([
      "shop/                      8 files",
      "├── .github/workflows/     1 file",
      "├── backend/               4 files",
      "│   └── src/               3 files",
      "│       └── modules/auth/  2 files",
      "├── frontend/app/          1 file",
      "└── 2 files                README.md, package.json",
    ]);
  });

  it("cuts a long list of root files to the width", () => {
    const files = Array.from({ length: 30 }, (_, index) => `file-${String(index).padStart(2, "0")}.txt`);
    const [, last] = renderTree(files, "app", 3, 60);
    expect(last.length).toBeLessThanOrEqual(60);
    expect(last).toMatch(/^└── 30 files {2}file-00\.txt, .*, …$/);
  });
});

describe("module summaries", () => {
  it("fit beside the longest module ID in 80 columns", () => {
    for (const id of [
      "workspace.fullstack", "server.express", "server.django", "server.gin", "serverless.convex", "serverless.supabase",
      "database.postgres", "auth.jwt", "auth.clerk", "auth.supabase", "auth.social", "auth.fine-grained",
      "infra.compose", "infra.kubernetes", "infra.terraform.shared", "infra.terraform.azure", "foundation.core",
      "styling.tailwind-shadcn", "deployment.docker", "deployment.render", "capability.synthetic-monitoring",
      "frontend.angular", "ui.omni",
    ]) {
      expect(moduleSummary(id), id).not.toBe(id);
      expect(moduleSummary(id).length, id).toBeLessThanOrEqual(48);
    }
  });
});
