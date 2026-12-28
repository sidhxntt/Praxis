import { PraxisConfig } from "../config/schema";
import { AnchorUse } from "./anchors";
import { CiCheck, CommandGroup, Package } from "./commands";
import { FRAMEWORK_NAMES } from "./knowledge";
import { code, list } from "./markdown";
import { ModuleContribution } from "./modules";
import { joinPath, ProjectSnapshot } from "./project";

export interface RenderContext {
  config: PraxisConfig;
  project: ProjectSnapshot;
  praxisVersion: string;
  modules: readonly string[];
  contributions: ModuleContribution[];
  anchors: AnchorUse[];
  commands: CommandGroup[];
  checks: CiCheck[];
  packages: Package[];
}

/** Folder of the frontend package, or undefined when there is none. */
export function frontendDirectory(config: PraxisConfig): string | undefined {
  if (config.projectType === "pro-backend" || !config.frontend) return undefined;
  return config.projectType === "fullstack" ? "frontend" : "";
}

/** Folder of the backend service (Express or Pro), or undefined when there is none. */
export function backendDirectory(config: PraxisConfig): string | undefined {
  if (config.projectType === "pro-backend") return "";
  if (!config.backend) return undefined;
  return config.projectType === "fullstack" ? "backend" : "";
}

/** The first candidate path that exists, relative to the project root. */
export function firstExisting(
  project: ProjectSnapshot,
  directory: string,
  candidates: string[],
): string | undefined {
  return candidates.map((candidate) => joinPath(directory, candidate)).find((file) => project.files.has(file));
}

export function expressServer(context: RenderContext): string | undefined {
  const directory = backendDirectory(context.config);
  if (directory === undefined || context.config.projectType === "pro-backend") return undefined;
  return firstExisting(context.project, directory, ["src/server.ts", "src/server.js"]);
}

const DATABASE_NAMES: Record<string, string> = { postgres: "PostgreSQL", mongo: "MongoDB" };
const AUTH_NAMES: Record<string, string> = {
  "self-hosted": "self-hosted email and password (JWT)",
  clerk: "Clerk",
  supabase: "Supabase Auth",
};
const CACHE_NAMES: Record<string, string> = { redis: "Redis", memcached: "Memcached" };
const DEPLOYMENT_NAMES: Record<string, string> = {
  docker: "Docker Compose",
  vercel: "Vercel",
  netlify: "Netlify",
  railway: "Railway",
  render: "Render",
};

/** Where a full-stack workspace's backend is, named after what it is. */
function fullstackBackend(config: Exclude<PraxisConfig, { projectType: "pro-backend" }>): string {
  if (config.serverless) {
    const platform = config.serverless.platform;
    return `${platform === "convex" ? "Convex" : "Supabase"} backend in ${code(`${platform}/`)}`;
  }
  return config.backend ? `Express API in ${code("backend/")}` : `API in ${code("backend/")}`;
}

/** One line per stack fact, for the top of AGENTS.md and ARCHITECTURE.md. */
export function stackLines(context: RenderContext): string[] {
  const { config } = context;
  if (config.projectType === "pro-backend") {
    const { pro } = config;
    const implied = pro.resolvedCapabilities.filter((item) => !pro.requestedCapabilities.includes(item));
    return [
      `Project: Praxis production backend, ${pro.stack === "python-django" ? "Django and Django REST Framework on Python, served by Gunicorn with Uvicorn workers" : "Go with Gin"}, PostgreSQL`,
      `Capabilities requested: ${pro.requestedCapabilities.join(", ") || "none"}`,
      `Capabilities implied by those: ${implied.join(", ") || "none"}`,
      ...(pro.cloud ? [`Terraform cloud: ${pro.cloud}`] : []),
      pro.stack === "python-django"
        ? "Tooling: PDM for dependencies (pyproject.toml); ruff, mypy, bandit and pytest"
        : "Tooling: Go modules; sqlc for queries; gofmt, go vet, golangci-lint and go test",
    ];
  }
  const language = config.language === "typescript" ? "TypeScript" : "JavaScript";
  const lines: string[] = [];
  const kind = {
    frontend: "Praxis frontend",
    backend: "Praxis backend",
    fullstack: `Praxis full-stack workspace: frontend in ${code("frontend/")}, ${fullstackBackend(config)}`,
  }[config.projectType];
  lines.push(`Project: ${kind}`);
  if (config.frontend) {
    const ui = config.frontend.ui?.mode === "template"
      ? `the ${config.frontend.ui.style} landing-page template`
      : "the starter UI";
    lines.push(`Frontend: ${FRAMEWORK_NAMES[config.frontend.framework]}, ${language}, Tailwind CSS and shadcn/ui, ${ui}`);
  }
  if (config.backend) {
    const parts = [
      `Express, ${language}`,
      config.backend.database === "none" ? "no database" : `${DATABASE_NAMES[config.backend.database]} through Prisma`,
      config.backend.auth === "none" ? "no authentication" : `${AUTH_NAMES[config.backend.auth]} authentication`,
      config.backend.cache === "none" ? "no cache" : `${CACHE_NAMES[config.backend.cache]} cache`,
    ];
    lines.push(`Backend: ${parts.join("; ")}`);
  }
  lines.push(
    `Deployment: ${config.deployment.length ? list(config.deployment.map((item) => DEPLOYMENT_NAMES[item])) : "none selected"}`,
  );
  lines.push(
    `Package manager: ${config.packageManager}. Use it for every command, and do not add another package manager's lockfile.`,
  );
  return lines;
}
