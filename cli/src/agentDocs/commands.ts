import { PraxisConfig } from "../config/schema";
import {
  CiStep,
  joinPath,
  ProjectSnapshot,
  readCiSteps,
  readMakeTargets,
  readScripts,
} from "./project";

export interface ProjectCommand {
  command: string;
  purpose: string;
}

export interface CommandGroup {
  title: string;
  commands: ProjectCommand[];
}

export interface CiCheck {
  /** The command CI runs, or the step's name for actions and scripts. */
  step: string;
  /** True when `step` is a shell command a developer can run locally. */
  runnable: boolean;
  enforces: string;
}

export interface Package {
  /** Folder relative to the project root; "" for the root. */
  directory: string;
  role: "workspace" | "frontend" | "backend" | "service";
  scripts: Record<string, string>;
}

export const CI_WORKFLOW = ".github/workflows/ci.yml";

/** The npm-style packages of a Flow project, root first. */
export function flowPackages(project: ProjectSnapshot, config: PraxisConfig): Package[] {
  if (config.projectType === "pro-backend") return [];
  const layout: Array<[string, Package["role"]]> = config.projectType === "fullstack"
    ? [["", "workspace"], ["frontend", "frontend"], ["backend", "backend"]]
    : [["", config.projectType]];
  return layout.flatMap(([directory, role]) => {
    const scripts = readScripts(project, directory);
    return scripts ? [{ directory, role, scripts }] : [];
  });
}

export function runScript(pm: string, script: string, directory = ""): string {
  const command = `${pm} run ${script}`;
  return directory ? `cd ${directory} && ${command}` : command;
}

const SCRIPT_PURPOSES: Readonly<Record<string, string>> = {
  dev: "Start the development server with reload",
  "dev:frontend": "Start only the frontend dev server",
  "dev:backend": "Start only the backend dev server",
  build: "Production build",
  start: "Run the production build",
  preview: "Serve the production build locally",
  lint: "Lint (ESLint)",
  test: "Run the tests",
  watch: "Rebuild on change",
  ng: "Run the Angular CLI",
  "db:generate": "Regenerate the Prisma client (also runs on install)",
  "db:migrate": "Create and apply a migration in development (prisma migrate dev)",
  "db:deploy": "Apply committed migrations (prisma migrate deploy)",
  "db:push": "Push the Prisma schema to the database (prisma db push)",
};

/** Lifecycle scripts the package manager runs by itself. */
function isLifecycleScript(name: string): boolean {
  return /^(pre|post)(install|build|test|dev|start|lint|pare|pack|publish)/.test(name) || name === "prepare";
}

export function flowCommands(project: ProjectSnapshot, config: PraxisConfig): CommandGroup[] {
  if (config.projectType === "pro-backend") return [];
  const pm = config.packageManager;
  const packages = flowPackages(project, config);
  const groups: CommandGroup[] = [];

  const setup: ProjectCommand[] = [
    {
      command: `${pm} install`,
      purpose: config.projectType === "fullstack"
        ? "Install both packages (one workspace install at the root)"
        : "Install dependencies",
    },
  ];
  for (const directory of packages.map((item) => item.directory)) {
    const example = joinPath(directory, ".env.example");
    if (!project.files.has(example)) continue;
    setup.push({
      command: `cp ${example} ${joinPath(directory, ".env")}`,
      purpose: "Create the local environment file, then fill in the blank values",
    });
  }
  groups.push({ title: "Set up", commands: setup });

  for (const item of packages) {
    const commands = Object.entries(item.scripts)
      .filter(([name]) => !isLifecycleScript(name))
      .map(([name, body]) => ({
        command: runScript(pm, name, item.directory),
        purpose: item.role === "workspace" && name === "dev"
          ? "Start the backend and the frontend together"
          : item.role === "workspace" && ["lint", "test", "build"].includes(name)
            ? `${SCRIPT_PURPOSES[name]} for the frontend, then the backend`
            : SCRIPT_PURPOSES[name] ?? `Runs \`${body}\``,
      }));
    if (commands.length === 0) continue;
    const title = item.role === "workspace"
      ? "Workspace (run from the root)"
      : config.projectType === "fullstack"
        ? `${item.role === "frontend" ? "Frontend" : "Backend"} package`
        : "Develop";
    groups.push({ title, commands });
  }
  return groups;
}

const SHELL_COMMAND = /^(pdm |go |docker compose |make )/;

const PRO_PURPOSES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^pdm install$/, "Install dependencies (writes pdm.lock when it is missing; commit it)"],
  [/^pdm lock$/, "Update pdm.lock after changing a dependency (commit it; the image and CI install from it)"],
  [/^go mod tidy$/, "Resolve dependencies and write go.sum (commit it)"],
  [/^docker compose up --build$/, "Run the whole stack in Docker"],
  [/^docker compose up -d --wait (.+)$/, "Start the backing services in Docker and wait until they are healthy"],
  [/^docker compose run --rm migrate$/, "Apply the SQL migrations in a one-off container"],
  [/manage\.py migrate$/, "Apply migrations"],
  [/manage\.py runserver$/, "Run the API on the host with the development settings"],
  [/^pdm run schema$/, "Regenerate openapi/openapi.yaml from the views (commit it)"],
  [/^go run \.\/cmd\/api$/, "Run the API on the host"],
  [/^make module /, "Rename the Go module path"],
];

/** Commands for a Pro project, read from its README, Makefile and CI. */
export function proCommands(project: ProjectSnapshot, config: PraxisConfig): CommandGroup[] {
  if (config.projectType !== "pro-backend") return [];
  const groups: CommandGroup[] = [];
  const readme = readmeShellLines(project.text("README.md"));
  const describe = (command: string) =>
    PRO_PURPOSES.find(([pattern]) => pattern.test(command))?.[1] ?? "See README.md";

  const setup: ProjectCommand[] = readme
    .filter((line) => /^(pdm install|go mod tidy)$/.test(line))
    .map((command) => ({ command, purpose: describe(command) }));
  if (project.files.has(".env.example")) {
    setup.push({
      command: "cp .env.example .env",
      purpose: "Optional local environment file; the app reads the process environment, so export it first (see README.md)",
    });
  }
  groups.push({ title: "Set up", commands: setup });

  const run = readme
    .filter((line) => SHELL_COMMAND.test(line) && !/^(pdm install|go mod tidy|make module )/.test(line))
    .map((command) => ({ command, purpose: describe(command) }));
  if (config.pro.stack === "python-django" && project.files.has("manage.py")) {
    run.push({
      command: "pdm run python manage.py makemigrations",
      purpose: "Create a migration after changing a model (commit it)",
    });
  }
  groups.push({ title: "Run", commands: run });

  const makefile = project.text("Makefile");
  if (makefile !== undefined) {
    const purposes: Record<string, string> = {
      deps: "Resolve dependencies and write go.sum",
      generate: "Regenerate sqlc queries and OpenAPI types",
      test: "Run the tests with the race detector",
      check: "Format, vet and lint locally (needs golangci-lint, govulncheck and gosec installed; CI runs pinned versions)",
      module: "Rename the Go module path to the repository's real import path",
    };
    groups.push({
      title: "Make targets",
      commands: readMakeTargets(makefile).map((target) => ({
        command: target === "module" ? `make module MODULE=github.com/your-org/${config.name}` : `make ${target}`,
        purpose: purposes[target] ?? "See the Makefile",
      })),
    });
  }
  return groups;
}

/** Commands inside ```sh fences of a README, in order and without duplicates. */
function readmeShellLines(readme: string | undefined): string[] {
  if (readme === undefined) return [];
  const lines: string[] = [];
  for (const block of readme.matchAll(/```(?:sh|bash)\n([\s\S]*?)```/g)) {
    for (const raw of block[1].split("\n")) {
      const line = raw.replace(/\s+#.*$/, "").trim();
      if (line && !lines.includes(line)) lines.push(line);
    }
  }
  return lines;
}

interface CheckRule {
  match: (step: CiStep) => boolean;
  enforces: (step: CiStep, project: ProjectSnapshot) => string | undefined;
}

const by = (pattern: RegExp) => (step: CiStep) => pattern.test(step.run ?? step.uses ?? "");

/** Steps that only prepare the runner; they enforce nothing. */
const SETUP_STEP = /(actions\/checkout|actions\/setup-|setup-pdm|setup-bun|corepack enable|^npm install --global "?npm@|^(npm|pnpm|yarn|bun) install$|^pdm install$|^go mod download$)/;

const CHECK_RULES: CheckRule[] = [
  { match: by(/gitleaks/), enforces: () => "No secrets anywhere in the Git history (gitleaks)" },
  { match: (step) => /go\.sum is missing/.test(step.run ?? ""), enforces: () => "go.sum is committed" },
  { match: (step) => /pdm\.lock is missing/.test(step.run ?? ""), enforces: () => "pdm.lock is committed" },
  {
    match: by(/^pdm install --check\b/),
    enforces: () => "Dependencies install exactly as pdm.lock pins them; a pyproject.toml change without `pdm lock` fails",
  },
  { match: by(/go mod tidy -diff/), enforces: () => "go.mod and go.sum are tidy" },
  { match: by(/^go mod verify$/), enforces: () => "Downloaded modules match go.sum" },
  { match: by(/gofmt -l/), enforces: () => "Every Go file is gofmt-formatted" },
  { match: by(/^go vet/), enforces: () => "go vet reports nothing" },
  { match: by(/^go test -race/), enforces: () => "Tests pass with the race detector" },
  { match: by(/golangci-lint/), enforces: () => "golangci-lint passes" },
  { match: by(/govulncheck/), enforces: () => "No known vulnerability is reachable from the code (govulncheck)" },
  { match: by(/gosec/), enforces: () => "gosec finds no security issues" },
  {
    match: by(/ruff check/),
    enforces: (_step, project) => {
      const select = /select = \[([^\]]*)\]/.exec(tomlSection(project.text("pyproject.toml"), "tool.ruff.lint"))?.[1];
      const rules = select?.match(/"([A-Z]+)"/g)?.map((rule) => rule.replace(/"/g, "")).join(", ");
      return `Ruff lint passes${rules ? ` (rule sets ${rules}, configured in pyproject.toml)` : ""}`;
    },
  },
  {
    match: by(/mypy/),
    enforces: (_step, project) =>
      /^strict = true$/m.test(tomlSection(project.text("pyproject.toml"), "tool.mypy"))
        ? "mypy passes in strict mode: every function is fully typed"
        : "mypy passes",
  },
  { match: by(/bandit/), enforces: () => "Bandit finds no security issues in the application code" },
  { match: by(/pip-audit/), enforces: () => "No known vulnerability in the pinned Python dependencies" },
  { match: by(/makemigrations --check/), enforces: () => "Every model change has a committed migration" },
  { match: by(/^pdm run schema-check\b/), enforces: () => "openapi/openapi.yaml matches the views, and drf-spectacular reports no warning" },
  { match: by(/manage\.py migrate/), enforces: () => "Migrations apply cleanly to PostgreSQL" },
  { match: by(/^pdm run pytest$/), enforces: () => "Tests pass against PostgreSQL" },
  { match: by(/check --deploy/), enforces: () => "Production settings pass Django's deployment checks" },
  { match: by(/^docker build/), enforces: () => "The production image builds" },
  { match: by(/trivy/), enforces: () => "The image has no HIGH or CRITICAL vulnerability (Trivy)" },
  {
    match: by(/checkov/),
    enforces: (_step, project) =>
      project.files.has(".checkov.yaml")
        ? "The Dockerfile, workflows, OpenAPI file and any Kubernetes or Terraform files pass Checkov, apart from the findings `.checkov.yaml` accepts, each with its reason"
        : "Dockerfiles, Compose and infrastructure files pass Checkov's misconfiguration scan",
  },
  { match: by(/sbom-action/), enforces: () => "An SBOM of the image is published with every run" },
  {
    match: (step) => /(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lock) is missing/.test(step.run ?? ""),
    enforces: () => "The lockfile is committed",
  },
  {
    match: (step) => /public-env\.mjs" example/.test(step.run ?? ""),
    enforces: (_step, project) => {
      const file = ["public-env.mjs", "frontend/public-env.mjs"].find((candidate) => project.files.has(candidate));
      return file
        ? `The build below gets every public setting \`.env.example\` lists (its value, or a placeholder where it is blank); a build without one stops and names it (\`${file}\`)`
        : "Nothing here: Angular builds read no environment variables, so there is no public setting to provide";
    },
  },
  {
    match: by(/^(npm ci|(pnpm|yarn|bun) install --frozen-lockfile)$/),
    enforces: () => "Dependencies install exactly as the lockfile pins them; a package.json change without a lockfile update fails",
  },
  {
    // The step is in every Flow workflow but runs only when the workflow's
    // PACKAGE_MANAGER is yarn (`if:`), so other projects do not list it.
    match: by(/^if ! yarn check --integrity;/),
    enforces: (_step, project) =>
      /^ {2}PACKAGE_MANAGER: yarn$/m.test(project.text(CI_WORKFLOW) ?? "")
        ? "yarn.lock matches every workspace's package.json, not only the root's (Yarn 1's frozen install checks the root alone)"
        : "",
  },
  { match: by(/^(npm|pnpm|yarn|bun) run lint$/), enforces: () => "ESLint reports no errors" },
  { match: by(/^(npm|pnpm|yarn|bun) run test$/), enforces: () => "Tests pass" },
  { match: by(/^(npm|pnpm|yarn|bun) run build$/), enforces: () => "The production build succeeds" },
  {
    match: by(/praxiflow@\S* doctor/),
    enforces: () =>
      "The project still matches praxis.config.json: module files, @praxis: anchors, wiring and dependencies (praxiflow doctor with the recorded Praxis version; passes with a notice while that version is not on npm)",
  },
];

/** The checks the generated CI workflow runs, in order, with what each enforces. */
export function ciChecks(project: ProjectSnapshot): CiCheck[] {
  const checks: CiCheck[] = [];
  for (const step of readCiSteps(project.text(CI_WORKFLOW))) {
    if (SETUP_STEP.test(step.run ?? step.uses ?? "")) continue;
    const rule = CHECK_RULES.find((candidate) => candidate.match(step));
    const runnable = step.run !== undefined && !step.run.includes("\n");
    // CI-only error annotations (`|| { echo "::error ..."; exit 1; }`) are dropped for display.
    const label = runnable
      ? step.run!.replace(/\s*\|\|\s*\{\s*echo "::error[\s\S]*$/, "")
      : step.name ?? actionName(step.uses ?? "");
    const enforces = rule?.enforces(step, project) ?? `Runs ${label}`;
    if (enforces) checks.push({ step: label, runnable, enforces });
  }
  return checks;
}

function actionName(uses: string): string {
  return uses.replace(/@.*$/, "");
}

/** The body of one [section] of a TOML file, up to the next section header. */
function tomlSection(contents: string | undefined, name: string): string {
  if (contents === undefined) return "";
  const lines = contents.split("\n");
  const start = lines.findIndex((line) => line.trim() === `[${name}]`);
  if (start === -1) return "";
  const end = lines.findIndex((line, index) => index > start && /^\[/.test(line));
  return lines.slice(start + 1, end === -1 ? undefined : end).join("\n");
}
