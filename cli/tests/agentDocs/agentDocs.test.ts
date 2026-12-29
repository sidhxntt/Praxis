import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveModuleIds, resolveModules } from "../../src/config/resolver";
import { PraxisConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
import { readCiSteps } from "../../src/agentDocs/project";
import { addableModules, addModuleToConfig } from "../../src/lifecycle/modules";
import { NEXT_AGENTS_MD } from "../../src/agentDocs/frameworks";
import { RenderContext, stackLines } from "../../src/agentDocs/context";
import {
  ARCHITECTURE_RECORD_FILE,
  ArchitectureRecord,
  DECISION_TEMPLATE_FILE,
  FIRST_DECISION_FILE,
  parseArchitectureRecord,
  renderDependencyCruiserConfig,
  renderGoArchLintConfig,
  renderImportLinterConfig,
  runArchitectureChecks,
} from "../../src/foundation";
import { projectPath } from "../../src/foundation/model";

const templatesRoot = path.resolve(__dirname, "../../templates");
const VERSION = "9.8.7";

const flow = (
  name: string,
  overrides: Partial<Extract<PraxisConfig, { projectType: "frontend" | "backend" | "fullstack" }>>,
): PraxisConfig => ({
  schemaVersion: 3,
  name,
  projectType: "fullstack",
  language: "typescript",
  frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
  backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" },
  deployment: [],
  packageManager: "npm",
  ...overrides,
} as PraxisConfig);

const pro = (
  name: string,
  stack: "python-django" | "go-gin",
  capabilities: string[],
  cloud?: "aws" | "azure" | "gcp",
): PraxisConfig => ({
  schemaVersion: 3,
  name,
  projectType: "pro-backend",
  pro: {
    stack,
    requestedCapabilities: capabilities,
    resolvedCapabilities: capabilities,
    ...(cloud ? { cloud } : {}),
  },
} as PraxisConfig);

/** Representative configurations: every project type, language, package manager and Pro stack. */
const CASES: Record<string, PraxisConfig> = {
  "quick fullstack (npm)": flow("quick-app", {}),
  "vue frontend (pnpm)": flow("vue-app", {
    projectType: "frontend",
    frontend: { framework: "vue", styling: "tailwind-shadcn", ui: { mode: "starter" } },
    backend: undefined,
    deployment: ["vercel"],
    packageManager: "pnpm",
  }),
  "javascript backend with supabase (yarn)": flow("api-app", {
    projectType: "backend",
    language: "javascript",
    frontend: undefined,
    backend: { framework: "express", database: "mongo", auth: "supabase", cache: "redis" },
    deployment: ["docker", "railway"],
    packageManager: "yarn",
  }),
  "vite hero fullstack with docker (bun)": flow("fs-app", {
    frontend: { framework: "vite", styling: "tailwind-shadcn", ui: { mode: "template", style: "omni" } },
    backend: { framework: "express", database: "postgres", auth: "clerk", cache: "memcached" },
    deployment: ["docker", "render", "vercel"],
    packageManager: "bun",
  }),
  "next supabase fullstack (npm, javascript)": flow("supa-app", {
    language: "javascript",
    backend: { framework: "express", database: "postgres", auth: "supabase", cache: "none" },
  }),
  "angular frontend": flow("ng-app", {
    projectType: "frontend",
    frontend: { framework: "angular", styling: "tailwind-shadcn", ui: { mode: "starter" } },
    backend: undefined,
  }),
  "django recommended": pro("django-app", "python-django", [
    "redis-cache", "background-jobs", "sentry", "prometheus", "opentelemetry", "nginx",
  ]),
  "django minimal": pro("django-min", "python-django", []),
  "go with jwt and kubernetes": pro("go-app", "go-gin", ["jwt-auth", "kubernetes"]),
};

const root = { path: "" };
const projects = new Map<string, string>();

beforeAll(async () => {
  root.path = await mkdtemp(path.join(os.tmpdir(), "praxis-agent-docs-"));
  for (const [label, config] of Object.entries(CASES)) {
    const destination = await generateProject(
      { ...config, installDependencies: false, initializeGit: false },
      { cwd: root.path, outDir: slug(label), praxisVersion: VERSION, templatesRoot },
    );
    projects.set(label, destination);
  }
}, 120_000);

afterAll(async () => {
  if (root.path) await rm(root.path, { recursive: true, force: true });
});

function slug(label: string): string {
  return label.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
}

function read(project: string, file: string): string {
  return readFileSync(path.join(project, file), "utf8");
}

/** Inline code spans outside fenced blocks. */
function inlineCode(markdown: string): string[] {
  const withoutFences = markdown.replace(/```[\s\S]*?```/g, "");
  return [...withoutFences.matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);
}

function looksLikePath(token: string): boolean {
  if (/\s/.test(token) || /^(\/|@|https?:)/.test(token) || /[=(<*:]/.test(token)) return false;
  if (/^\d+(\.\d+)+$/.test(token)) return false;
  return token.includes("/") || /\.[A-Za-z]{1,6}$/.test(token);
}

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`\n## ${heading}\n`);
  if (start === -1) return "";
  const end = markdown.indexOf("\n## ", start + 1);
  return markdown.slice(start, end === -1 ? undefined : end);
}

/** A ### subsection, up to the next heading. */
function subsection(markdown: string, heading: string): string {
  const start = markdown.indexOf(`\n### ${heading}\n`);
  if (start === -1) return "";
  const end = markdown.slice(start + 1).search(/\n#{2,3} /);
  return markdown.slice(start, end === -1 ? undefined : start + 1 + end);
}

/** Module ids listed under "Modules you can add", with whether the line asks for --cloud. */
function listedModules(agents: string): Array<{ id: string; needsCloud: boolean }> {
  return subsection(agents, "Modules you can add")
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .flatMap((line) => line.slice(line.indexOf(":") + 1).split(/, (?=`)/))
    .map((item) => ({ id: /`([^`]+)`/.exec(item)![1], needsCloud: item.includes("--cloud") }));
}

function scriptsOf(project: string, directory: string): Record<string, string> {
  return (JSON.parse(read(project, path.join(directory, "package.json"))) as { scripts?: Record<string, string> }).scripts ?? {};
}

function composeServices(project: string): string[] {
  const compose = read(project, "docker-compose.yml");
  const body = compose.slice(compose.indexOf("\nservices:\n"));
  return [...body.matchAll(/^ {2}([a-zA-Z0-9_.-]+):\s*$/gm)].map((match) => match[1]);
}

/** Throws unless `command` is defined by the project it is printed in. */
function assertCommandExists(project: string, config: PraxisConfig, raw: string): void {
  const command = raw.replace(/^([A-Z_]+=\S+\s+)+/, "");
  const pm = config.projectType === "pro-backend" ? undefined : config.packageManager;
  let match: RegExpExecArray | null;
  if ((match = /^(?:cd (\S+) && )?(npm|pnpm|yarn|bun) run (\S+)$/.exec(command))) {
    expect(match[2], raw).toBe(pm);
    expect(Object.keys(scriptsOf(project, match[1] ?? "")), raw).toContain(match[3]);
  } else if ((match = /^(npm|pnpm|yarn|bun) (?:install|ci)(?: --frozen-lockfile)?$/.exec(command))) {
    expect(match[1], raw).toBe(pm);
    expect(existsSync(path.join(project, "package.json")), raw).toBe(true);
  } else if ((match = /^cp (\S+) (\S+)$/.exec(command))) {
    expect(existsSync(path.join(project, match[1])), raw).toBe(true);
    expect(match[2], raw).toBe(match[1].replace(/\.example$/, ""));
  } else if ((match = /^make (\S+)/.exec(command))) {
    expect(read(project, "Makefile"), raw).toMatch(new RegExp(`^${match[1]}:`, "m"));
  } else if (/^pdm (install( --check --frozen-lockfile)?|lock)$/.test(command)) {
    expect(existsSync(path.join(project, "pyproject.toml")), raw).toBe(true);
  } else if ((match = /^pdm run python (\S+)/.exec(command))) {
    expect(existsSync(path.join(project, match[1])), raw).toBe(true);
  } else if ((match = /^pdm run ([\w-]+)/.exec(command))) {
    // A [tool.pdm.scripts] entry, or a pinned dependency that installs the executable.
    const pyproject = read(project, "pyproject.toml");
    const scripts = pyproject.split("[tool.pdm.scripts]\n")[1]?.split(/^\[/m)[0] ?? "";
    if (!new RegExp(`^${match[1]} = `, "m").test(scripts)) {
      expect(pyproject, raw).toMatch(new RegExp(`"${match[1]}(\\[[^\\]]*\\])?==`));
    }
  } else if ((match = /^go run (\.\/\S+)$/.exec(command))) {
    expect(existsSync(path.join(project, match[1], "main.go")), raw).toBe(true);
  } else if (/^(go |gofmt )/.test(command)) {
    expect(existsSync(path.join(project, "go.mod")), raw).toBe(true);
  } else if ((match = /^docker compose up -d --wait (.+)$/.exec(command))) {
    for (const service of match[1].split(/\s+/)) expect(composeServices(project), raw).toContain(service);
  } else if ((match = /^docker compose run --rm (\S+)$/.exec(command))) {
    expect(composeServices(project), raw).toContain(match[1]);
  } else if (command === "docker compose up --build") {
    expect(existsSync(path.join(project, "docker-compose.yml")), raw).toBe(true);
  } else if (/^docker build /.test(command)) {
    expect(existsSync(path.join(project, "Dockerfile")), raw).toBe(true);
  } else {
    throw new Error(`Unrecognised command in AGENTS.md: ${raw}`);
  }
}

/** Commands printed in AGENTS.md: the command tables and the pre-finish checklist. */
function printedCommands(agents: string): string[] {
  const tableCommands = section(agents, "Commands")
    .split("\n")
    .filter((line) => line.startsWith("| `"))
    .map((line) => /^\| `([^`]+)`/.exec(line)![1]);
  const checklist = /```sh\n([\s\S]*?)```/.exec(section(agents, "Before you finish a change"))?.[1]
    .split("\n").filter(Boolean) ?? [];
  expect(tableCommands.length).toBeGreaterThan(0);
  return [...tableCommands, ...checklist];
}

const isExpress = (config: PraxisConfig) => config.projectType !== "pro-backend" && config.backend !== undefined;
const isDjango = (config: PraxisConfig) => config.projectType === "pro-backend" && config.pro.stack === "python-django";
const isGin = (config: PraxisConfig) => config.projectType === "pro-backend" && config.pro.stack === "go-gin";
// Express, Django and Gin projects get their agent files from praxis.architecture.json (foundation.core);
// frontend-only projects keep the 1.x agent files.
const isFoundation = (config: PraxisConfig) => isExpress(config) || isGin(config);
const LEGACY_LABELS = Object.keys(CASES).filter((label) => !isFoundation(CASES[label]) && !isDjango(CASES[label]));
const FOUNDATION_LABELS = Object.keys(CASES).filter((label) => isFoundation(CASES[label]));
const DJANGO_LABELS = Object.keys(CASES).filter((label) => isDjango(CASES[label]));

describe.each(LEGACY_LABELS)("agent files for %s", (label) => {
  const config = CASES[label];
  const project = () => projects.get(label)!;

  it("writes AGENTS.md, ARCHITECTURE.md and a one-line CLAUDE.md that imports AGENTS.md", () => {
    const claude = read(project(), "CLAUDE.md");
    // A project with a frontend has the design kit (foundation.design): one more line points at it.
    const kit = existsSync(path.join(project(), ".claude/skills/web-design/SKILL.md"));
    const lines = claude.trimEnd().split("\n").filter(Boolean);
    expect(lines).toHaveLength(kit ? 2 : 1);
    expect(lines[0]).toContain("@AGENTS.md");
    if (kit) expect(lines[1]).toContain(".claude/skills/web-design");
    expect(read(project(), "AGENTS.md")).toMatch(new RegExp(`^# AGENTS\\.md — ${config.name}\\n`));
    expect(read(project(), "ARCHITECTURE.md")).toMatch(new RegExp(`^# How ${config.name} is put together\\n`));
  });

  it("names only paths that exist in the generated project", () => {
    const readme = read(project(), "README.md");
    // Module ids such as cache.redis look like file names; they are checked below.
    const agents = read(project(), "AGENTS.md").replace(subsection(read(project(), "AGENTS.md"), "Modules you can add"), "");
    const documents = [agents, read(project(), "ARCHITECTURE.md"), readme.slice(readme.indexOf("## Working on this project with agents"))];
    const paths = documents.flatMap(inlineCode).filter(looksLikePath);
    expect(paths.length).toBeGreaterThan(5);
    for (const candidate of new Set(paths)) {
      const relative = candidate.replace(/\/$/, "");
      if (/(^|\/)\.env$/.test(relative)) {
        // The user creates .env; the docs may name it only beside its .env.example.
        expect(existsSync(path.join(project(), `${relative}.example`)) || relative === ".env", candidate).toBe(true);
        continue;
      }
      expect(existsSync(path.join(project(), relative)), `${candidate} is mentioned but missing`).toBe(true);
      if (candidate.endsWith("/")) expect(statSync(path.join(project(), relative)).isDirectory(), candidate).toBe(true);
    }
  });

  it("prints only commands the project defines, for the chosen package manager", () => {
    const agents = read(project(), "AGENTS.md");
    for (const command of printedCommands(agents)) assertCommandExists(project(), config, command);
    if (config.projectType !== "pro-backend") {
      const others = ["npm", "pnpm", "yarn", "bun"].filter((pm) => pm !== config.packageManager);
      for (const other of others) {
        expect(section(agents, "Commands")).not.toMatch(new RegExp(`\`(cd \\S+ && )?${other} (run|install)`));
      }
    }
  });

  it("lists every command the generated CI runs, with what it enforces", () => {
    const agents = read(project(), "AGENTS.md");
    const steps = readCiSteps(read(project(), ".github/workflows/ci.yml"));
    const enforced = section(agents, "Rules enforced by CI");
    expect(enforced).toContain("`.github/workflows/ci.yml`");
    for (const step of steps) {
      if (!step.run || step.run.includes("\n") || /install$|corepack enable|^npm install --global "?npm@|^go mod download$/.test(step.run)) continue;
      const shown = step.run.replace(/\s*\|\|\s*\{\s*echo "::error[\s\S]*$/, "").replace(/\|/g, "\\|");
      expect(enforced, step.run).toContain(shown);
    }
    expect(enforced).not.toMatch(/\| Runs /);
  });

  it("documents every @praxis: anchor, and load-bearing ones name real patches", async () => {
    const agents = read(project(), "AGENTS.md");
    const anchors = await findAnchorsIndependently(project());
    if (anchors.length === 0) {
      expect(section(agents, "Praxis anchors")).toContain("This project has no @praxis: anchors");
    } else {
      expect(section(agents, "Praxis anchors")).toContain("| Where | Anchor | What goes there | Load-bearing |");
    }
    const manifests = await loadManifests();
    for (const anchor of anchors) {
      const row = agents.split("\n").find((line) =>
        line.startsWith(`| \`${anchor.file}\` line ${anchor.line} | \`@praxis:${anchor.name}\``));
      expect(row, `${anchor.file}:${anchor.line} @praxis:${anchor.name}`).toBeDefined();
      const owners = /\| Yes: ([^|]+) \|$/.exec(row!)?.[1].split(", ").map((item) => item.replace(/ \(in this project\)$/, ""));
      for (const owner of owners ?? []) {
        const patches = manifests.get(owner)?.patches ?? [];
        expect(
          patches.some((patch) => patch.find.includes(`@praxis:${anchor.name}`) && anchor.file.endsWith(patch.file)),
          `${owner} patches @praxis:${anchor.name} in ${anchor.file}`,
        ).toBe(true);
      }
    }
  });

  it("records praxisVersion and the resolved modules in praxis.config.json", () => {
    const record = JSON.parse(read(project(), "praxis.config.json"));
    expect(record.praxisVersion).toBe(VERSION);
    // The record lists the 2.0 module IDs; ARCHITECTURE.md describes the templates that composed them.
    expect(record.schemaVersion).toBe(4);
    expect(record.modules).toEqual(resolveModuleIds(config));
    const architecture = read(project(), "ARCHITECTURE.md");
    for (const id of resolveModules(config)) expect(architecture).toContain(`\n### ${id}\n`);
  });

  it("links the agent files from the README and says how to regenerate with the same version", () => {
    const readme = read(project(), "README.md");
    expect(readme).toContain("`AGENTS.md`");
    expect(readme).toContain("`ARCHITECTURE.md`");
    const command = `npx praxiflow@${VERSION} --config praxis.config.json --out ../${config.name}-regenerated`;
    expect(readme).toContain(command);
    expect(read(project(), "AGENTS.md")).toContain(command);
  });

  it("gives the extension rules for the chosen stack only", () => {
    const rules = section(read(project(), "AGENTS.md"), "Rules CI does not enforce");
    const has = (title: string) => rules.includes(`\n### ${title}\n`);
    const isPro = config.projectType === "pro-backend";
    expect(has("Standard frontend")).toBe(!isPro && !!config.frontend);
    expect(has("Standard Express")).toBe(!isPro && !!config.backend);
    expect(has("Full-stack workspace")).toBe(config.projectType === "fullstack");
    expect(has("Django/DRF")).toBe(isPro && config.pro.stack === "python-django");
    expect(has("Go/Gin")).toBe(isPro && config.pro.stack === "go-gin");
    expect(rules.includes("Kubernetes owns workloads")).toBe(existsSync(path.join(project(), "k8s")));
    expect(rules.includes("Terraform owns cloud resources")).toBe(existsSync(path.join(project(), "infra/terraform")));
    expect(rules.includes("Compose is local topology")).toBe(existsSync(path.join(project(), "docker-compose.yml")));
  });

  it("adds Supabase access-rule guidance exactly when Supabase auth is selected", () => {
    const agents = read(project(), "AGENTS.md");
    const supabase = config.projectType !== "pro-backend" && config.backend?.auth === "supabase";
    expect(agents.includes("## Supabase access rules (RLS)")).toBe(supabase);
    if (supabase) {
      expect(agents).toContain("enable row level security");
      expect(agents).toContain("SUPABASE_SERVICE_ROLE_KEY bypasses RLS");
      expect(agents).toContain("with check ((select auth.uid()) = user_id)");
    }
  });

  it("says how to change the foundation, with the modules add accepts for this exact project", () => {
    const agents = read(project(), "AGENTS.md");
    const day2 = section(agents, "Changing the foundation");
    for (const command of [
      `npx praxiflow@${VERSION} add <module> --dry-run`,
      `npx praxiflow@${VERSION} doctor`,
      `npx praxiflow@${VERSION} diff --stat`,
      `npx praxiflow@${VERSION} client <openapi> --out <dir>`,
      `npx -y praxiflow@${VERSION} mcp`,
    ]) expect(day2, command).toContain(`| \`${command}\` |`);
    const listed = listedModules(agents);
    expect(listed.length).toBeGreaterThan(0);
    // Every listed module is one add accepts as it stands (with a cloud when the line says so)...
    for (const { id, needsCloud } of listed) {
      const change = addModuleToConfig(config, id, needsCloud ? { cloud: "aws" } : {});
      expect(change.alreadyPresent, id).toBeUndefined();
      expect(change.module).toBe(id);
    }
    // ...and every module add accepts is listed.
    const ids = listed.map((item) => item.id);
    for (const id of addableModules(config)) {
      let accepted: string | undefined;
      for (const options of [{}, { cloud: "aws" }]) {
        try {
          const change = addModuleToConfig(config, id, options);
          if (!change.alreadyPresent) accepted = change.module;
          break;
        } catch {
          // Refused for this project: in a slot another module holds, incompatible, or needs a cloud.
        }
      }
      if (accepted) expect(ids, id).toContain(accepted);
      else expect(ids, id).not.toContain(id);
    }
  });

  it("runs praxiflow doctor in CI with the recorded version, skipping with a notice before it is published", () => {
    const workflow = read(project(), ".github/workflows/ci.yml");
    const step = readCiSteps(workflow).find((item) => item.name === "Praxis doctor");
    expect(step?.run).toContain(`version=$(node -p "require('./praxis.config.json').praxisVersion")`);
    expect(step?.run).toContain('npm view "praxiflow@$version" version');
    expect(step?.run).toContain("::notice file=praxis.config.json::");
    expect(step?.run).toMatch(/npx --yes "praxiflow@\$version" doctor$/);
    const agents = read(project(), "AGENTS.md");
    expect(section(agents, "Rules enforced by CI")).toContain("| Praxis doctor | The project still matches praxis.config.json");
    expect(section(agents, "Changing the foundation")).toContain("the step prints a notice and passes");
  });

  it("keeps the document outline stable", () => {
    const outline = (markdown: string) => markdown.split("\n").filter((line) => /^#{1,3} /.test(line));
    expect({
      agents: outline(read(project(), "AGENTS.md")),
      architecture: outline(read(project(), "ARCHITECTURE.md")).filter((line) => !line.startsWith("### ")),
    }).toMatchSnapshot();
  });
});

describe("agent files content", () => {
  it("states the Go startup and shutdown order of the composition root", () => {
    const architecture = read(projects.get("go with jwt and kubernetes")!, "ARCHITECTURE.md");
    expect(architecture).toContain("cmd/api");
    expect(architecture).toContain("lifecycle");
    expect(architecture).toMatch(/reverse/);
  });

  it("describes the Django layout and its import-linter contracts", () => {
    const project = projects.get("django recommended")!;
    const agents = read(project, "AGENTS.md");
    expect(agents).toContain("modules/<feature>/");
    expect(agents).toContain("pdm run architecture");
    const architecture = read(project, "ARCHITECTURE.md");
    expect(architecture).toContain("core/platform");
    expect(architecture).toContain("import-linter");
  });

  it("lists only modules whose slot is free and leaves out the ones already present", () => {
    const ids = (label: string) => listedModules(read(projects.get(label)!, "AGENTS.md")).map((item) => item.id);
    const vue = ids("vue frontend (pnpm)");
    expect(vue).toEqual(expect.arrayContaining(["deployment.docker", "deployment.netlify"]));
    expect(vue).not.toContain("deployment.vercel");
  });

  it("ships Next.js's own AGENTS.md blocks in a Next.js app folder, so next dev leaves the tree clean", () => {
    expect(read(projects.get("quick fullstack (npm)")!, "frontend/AGENTS.md")).toBe(NEXT_AGENTS_MD);
    expect(read(projects.get("next supabase fullstack (npm, javascript)")!, "frontend/AGENTS.md")).toBe(NEXT_AGENTS_MD);
    expect(existsSync(path.join(projects.get("vite hero fullstack with docker (bun)")!, "frontend/AGENTS.md"))).toBe(false);
    expect(read(projects.get("quick fullstack (npm)")!, "AGENTS.md")).not.toContain("nextjs-agent-rules");
  });

  it("is deterministic: the same configuration renders byte-identical files", async () => {
    const config = CASES["vite hero fullstack with docker (bun)"];
    const again = await generateProject(
      { ...config, installDependencies: false, initializeGit: false },
      { cwd: root.path, outDir: "determinism", praxisVersion: VERSION, templatesRoot },
    );
    for (const file of ["AGENTS.md", "ARCHITECTURE.md", "CLAUDE.md", "README.md", "praxis.config.json", ARCHITECTURE_RECORD_FILE, FIRST_DECISION_FILE, "backend/.dependency-cruiser.cjs"]) {
      expect(read(again, file), file).toBe(read(projects.get("vite hero fullstack with docker (bun)")!, file));
    }
  });
});

/** Every text file of a generated project, by project-relative POSIX path. */
async function projectFiles(project: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  async function walk(relative: string): Promise<void> {
    for (const entry of await readdir(path.join(project, relative), { withFileTypes: true })) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && entry.name !== ".git") await walk(child);
        continue;
      }
      const buffer = await readFile(path.join(project, child));
      if (!buffer.includes(0)) files.set(child, buffer.toString("utf8"));
    }
  }
  await walk("");
  return files;
}

describe.each(FOUNDATION_LABELS)("foundation.core agent files for %s", (label) => {
  const config = CASES[label];
  const project = () => projects.get(label)!;
  const record = (): ArchitectureRecord => parseArchitectureRecord(JSON.parse(read(project(), ARCHITECTURE_RECORD_FILE)));

  it("writes a valid architecture record that matches the project", () => {
    const architecture = record();
    if (config.projectType === "pro-backend") {
      // packageManager is the one npx praxiflow runs with; a Go project has no other.
      expect(architecture).toMatchObject({ architecture: "server", stack: "gin", praxisVersion: VERSION, packageManager: "npm", root: "", frontend: null });
      expect(architecture.capabilities).toEqual(config.pro.resolvedCapabilities);
      expect(architecture.features).toEqual(config.pro.resolvedCapabilities.includes("jwt-auth") ? ["auth"] : []);
    } else {
      expect(architecture).toMatchObject({ architecture: "server", stack: "express", praxisVersion: VERSION, packageManager: config.packageManager });
      expect(architecture.root).toBe(config.projectType === "fullstack" ? "backend" : "");
      expect(architecture.frontend).toBe(config.projectType === "fullstack" ? "frontend" : null);
      // A 1.x configuration is read as 2.0: every auth provider brings the auth module.
      expect(architecture.features).toEqual(config.backend!.auth === "none" ? [] : ["auth"]);
      expect(architecture.capabilities).toEqual(resolvedCapabilities(config));
    }
    expect(architecture.commands.verify).toBe(`npx praxiflow@${VERSION} verify`);
  });

  it("writes AGENTS.md, ARCHITECTURE.md, CLAUDE.md, the folder notes and decision record 0001 from it", () => {
    for (const file of ["AGENTS.md", "ARCHITECTURE.md", "CLAUDE.md", FIRST_DECISION_FILE, DECISION_TEMPLATE_FILE]) {
      expect(existsSync(path.join(project(), file)), file).toBe(true);
    }
    expect(read(project(), "CLAUDE.md")).toContain("Read @AGENTS.md");
    for (const note of record().folderNotes) expect(existsSync(path.join(project(), projectPath(record(), note.path))), note.path).toBe(true);
    expect(read(project(), FIRST_DECISION_FILE)).toMatch(/^- Date: \d{4}-\d{2}-\d{2}$/m);
    expect(read(project(), FIRST_DECISION_FILE)).toContain(`Recorded by: Praxis ${VERSION}, at generation`);
  });

  it("writes its enforcement config from the record", () => {
    const architecture = record();
    const written = read(project(), projectPath(architecture, architecture.enforcement.config));
    if (architecture.stack === "gin") expect(written).toBe(renderGoArchLintConfig(architecture));
    else expect(written).toBe(renderDependencyCruiserConfig(architecture));
  });

  it("passes its own architecture checks", async () => {
    const findings = runArchitectureChecks(record(), await projectFiles(project()));
    expect(findings.filter((finding) => finding.severity === "error")).toEqual([]);
  });

  it("names commands the backend defines", () => {
    const architecture = record();
    if (architecture.stack === "gin") {
      // Go commands name a package of this project or a tool at an exact version.
      for (const [name, command] of Object.entries(architecture.commands)) {
        if (name === "verify") continue;
        for (const target of command.match(/\.\/cmd\/\w+/g) ?? []) expect(existsSync(path.join(project(), target)), `${name}: ${command}`).toBe(true);
        for (const tool of command.match(/go run [\w./-]+@\S+/g) ?? []) expect(tool, name).toMatch(/@v\d+\.\d+\.\d+$/);
      }
      return;
    }
    const manifest = JSON.parse(read(project(), projectPath(architecture, "package.json")));
    for (const [name, command] of Object.entries(architecture.commands)) {
      if (name === "verify") continue;
      const script = /\brun ([\w:-]+)$/.exec(command)?.[1];
      expect(manifest.scripts?.[script!], `${name}: ${command}`).toBeDefined();
    }
  });

  it("links the agent files from the README and says how to regenerate with the same version", () => {
    const readme = read(project(), "README.md");
    expect(readme).toContain("## Working on this project with agents");
    expect(readme).toContain(ARCHITECTURE_RECORD_FILE);
    expect(readme).toContain(`npx praxiflow@${VERSION} --config praxis.config.json`);
  });
});

describe.each(DJANGO_LABELS)("foundation.core agent files for %s", (label) => {
  const project = () => projects.get(label)!;
  const record = (): ArchitectureRecord => parseArchitectureRecord(JSON.parse(read(project(), ARCHITECTURE_RECORD_FILE)));

  it("writes a valid architecture record that matches the project", () => {
    expect(record()).toMatchObject({ architecture: "server", stack: "django", language: "python", root: "", frontend: null, praxisVersion: VERSION });
    expect(record().commands.verify).toBe(`npx praxiflow@${VERSION} verify`);
  });

  it("writes the agent files, the folder notes and decision record 0001 from it", () => {
    for (const file of ["AGENTS.md", "ARCHITECTURE.md", "CLAUDE.md", FIRST_DECISION_FILE, DECISION_TEMPLATE_FILE]) {
      expect(existsSync(path.join(project(), file)), file).toBe(true);
    }
    for (const note of record().folderNotes) expect(existsSync(path.join(project(), note.path)), note.path).toBe(true);
    expect(read(project(), FIRST_DECISION_FILE)).toContain("Server architecture, Python + Django REST Framework");
  });

  it("writes the import-linter contracts into pyproject.toml from the record, once", () => {
    const pyproject = read(project(), "pyproject.toml");
    expect(pyproject.split("[tool.importlinter]")).toHaveLength(2);
    expect(pyproject.endsWith(renderImportLinterConfig(record()))).toBe(true);
  });

  it("passes its own architecture checks", async () => {
    const findings = runArchitectureChecks(record(), await projectFiles(project()));
    expect(findings.filter((finding) => finding.severity === "error")).toEqual([]);
  });

  it("names commands pyproject.toml defines", () => {
    const pyproject = read(project(), "pyproject.toml");
    for (const [name, command] of Object.entries(record().commands)) {
      if (name === "verify") continue;
      const script = /^pdm run ([\w-]+)/.exec(command)?.[1];
      expect(script, `${name}: ${command}`).toBeDefined();
      // A pdm script, or a tool the dependencies install (celery, python).
      if (!["celery", "python"].includes(script!)) expect(pyproject, `${name}: ${command}`).toContain(`\n${script} = `);
    }
  });
});

/** The capabilities a 1.x Express configuration resolves to in 2.0. */
function resolvedCapabilities(config: Extract<PraxisConfig, { projectType: "backend" | "fullstack" }>): string[] {
  if (!config.backend) return [];
  const capabilities: string[] = [];
  if (config.backend!.auth === "self-hosted") capabilities.push("jwt-auth");
  if (config.backend!.cache !== "none") capabilities.push("redis-cache");
  return capabilities;
}

async function findAnchorsIndependently(project: string): Promise<Array<{ file: string; line: number; name: string }>> {
  const found: Array<{ file: string; line: number; name: string }> = [];
  async function walk(relative: string): Promise<void> {
    for (const entry of await readdir(path.join(project, relative), { withFileTypes: true })) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && entry.name !== ".git") await walk(child);
        continue;
      }
      if (["AGENTS.md", "ARCHITECTURE.md", "CLAUDE.md"].includes(child)) continue;
      const buffer = await readFile(path.join(project, child));
      if (buffer.includes(0)) continue;
      buffer.toString("utf8").split("\n").forEach((text, index) => {
        for (const match of text.matchAll(/@praxis:([a-z0-9][a-z0-9-]*)/g)) {
          found.push({ file: child, line: index + 1, name: match[1] });
        }
      });
    }
  }
  await walk("");
  return found;
}

async function loadManifests(): Promise<Map<string, { patches?: Array<{ file: string; find: string }> }>> {
  const manifests = new Map<string, { patches?: Array<{ file: string; find: string }> }>();
  for (const entry of await readdir(templatesRoot, { withFileTypes: true })) {
    const file = path.join(templatesRoot, entry.name, "manifest.json");
    if (entry.isDirectory() && existsSync(file)) manifests.set(entry.name, JSON.parse(readFileSync(file, "utf8")));
  }
  return manifests;
}

describe("the full-stack project line names the backend it has", () => {
  const firstLine = (config: PraxisConfig) => stackLines({ config } as RenderContext)[0];

  it("Express in backend/", () => {
    expect(firstLine(flow("shop", {}))).toBe("Project: Praxis full-stack workspace: frontend in `frontend/`, Express API in `backend/`");
  });

  it.each(["convex", "supabase"] as const)("%s at the repository root, not an Express API", (platform) => {
    const config = flow("notes", {
      backend: undefined,
      serverless: {
        architecture: "serverless",
        platform,
        auth: { provider: "platform", social: false, fineGrained: false },
        capabilities: { requested: [], resolved: [] },
        environments: ["dev", "prod"],
      },
    } as never);
    const line = firstLine(config);
    expect(line).toContain(`${platform === "convex" ? "Convex" : "Supabase"} backend in \`${platform}/\``);
    expect(line).not.toContain("Express");
  });
});

describe("the design skills", () => {
  it("only point at files that exist", async () => {
    const skills = path.join(__dirname, "../../templates/foundation.design/files/skills");
    const files = (await readdir(skills, { recursive: true })).filter((file) => file.endsWith(".md"));
    const dead: string[] = [];
    for (const file of files) {
      const text = await readFile(path.join(skills, file), "utf8");
      for (const [link] of text.matchAll(/(?<![\w/.-])(?:\.claude\/skills\/)?[\w./-]*references\/[\w-]+\.md/g)) {
        // A path from the project's root, one beside the file, or one in a skill the sentence names.
        const candidates = link.startsWith(".claude/skills/")
          ? [link.slice(".claude/skills/".length)]
          : [path.join(path.dirname(file), link), ...[...text.matchAll(/`([\w-]+)` skill/g)].map(([, skill]) => path.join(skill, link))];
        if (!candidates.some((candidate) => existsSync(path.join(skills, candidate)))) dead.push(`${file}: ${link}`);
      }
    }
    expect(files.length).toBeGreaterThan(10);
    expect(dead).toEqual([]);
  });
});
