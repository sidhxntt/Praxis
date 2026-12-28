/**
 * Static knowledge the agent files draw on. Everything here is either copied
 * from the Praxis docs (and checked against them by tests) or describes a
 * template's own files. Facts about one generated project come from reading
 * that project, not from this file.
 */

/**
 * Extension rules per stack, copied verbatim from the bullet lists in
 * docs/extending-generated-projects.md. tests/agentDocs fails on drift.
 */
export const STACK_RULES = {
  "Standard frontend": [
    "Follow the framework's own conventions for routes, pages and components.",
    "Use the design tokens in the theme file and the rules in DESIGN.md instead of one-off colours, fonts or spacing.",
    "Keep one UI component tree; in Next.js and Vite projects, add shadcn/ui components with the shadcn CLI so they land in it through the @/ alias.",
    "Never put a secret in a frontend environment variable: every variable with a public prefix is sent to the browser.",
  ],
  "Standard Express": [
    "Keep routes thin; put reusable policy in services.",
    "Isolate each external integration behind a small module.",
    "Register initialization in the startup block and cleanup as a shutdown task, so a failed startup rolls back what it opened.",
    "Do not connect clients during module import if failure cannot be rolled back.",
    "Cover new routes with a test beside the health smoke test; it imports the app with START_SERVER=false and needs no running services.",
  ],
  "Django/DRF": [
    "Create bounded Django applications or focused core modules.",
    "Keep settings environment-specific: shared values in the base settings, overrides in development, production and test.",
    "Keep views transport-oriented; put permission and domain policy in explicit, testable code.",
    "Make every schema change through a migration and commit it.",
    "Add Celery tasks only when the worker and broker topology exists.",
  ],
  "Go/Gin": [
    "Keep handlers transport-oriented and services policy-oriented.",
    "Keep persistence behind narrow typed interfaces defined where they are used.",
    "Wire implementations explicitly in the command entry points; there is no container or plugin discovery.",
    "Close every constructed dependency, in reverse order of construction.",
    "Update sqlc queries and migrations together.",
  ],
  "Full-stack workspace": [
    "Put browser code and public environment variables in the frontend package.",
    "Put secrets, persistence, auth middleware and cache clients in the backend package.",
    "Keep the contract between the packages explicit over HTTP; neither imports the other's source.",
  ],
  Infrastructure: [
    "Compose is local topology; do not treat it as cloud provisioning.",
    "Kubernetes owns workloads and rollout behavior; keep probes aligned with application semantics.",
    "Terraform owns cloud resources/state; do not place application migration or secret values in Terraform source.",
    "Changes crossing application and infrastructure layers require tests/evidence in every affected layer.",
  ],
} as const;

export type RuleSection = keyof typeof STACK_RULES;

/** What each `@praxis:` anchor marks, by name. */
export const ANCHOR_PURPOSES: Readonly<Record<string, string>> = {
  imports: "Imports for code that modules add to this file",
  startup: "Startup steps; they run in order before the server accepts traffic",
  middleware: "Middleware and routes registered after the base middleware and before the error handler",
  routes: "Routes registered on the router before the health and fallback routes",
  models: "Prisma models added by modules",
  settings: "Settings added by capabilities",
  "installed-apps": "Django applications added to INSTALLED_APPS",
  "middleware-before": "Middleware that must run before Django's security middleware",
  "middleware-after": "Middleware that must run after the base middleware stack",
  urls: "URL patterns added ahead of the base routes",
  dependencies: "Runtime dependencies added by capabilities",
  "dev-dependencies": "Development dependencies added by capabilities",
  services: "Compose services added by capabilities",
  "api-environment": "Environment variables injected into the API container",
  "api-dependencies": "Services the API container waits for",
  resources: "Kubernetes resources added to the kustomization",
  images: "Container images managed by the kustomization",
  "container-env": "Environment variables for the API container",
  "init-env": "Environment variables for the init container",
  replicas: "Replica count for the API Deployment",
  "pod-reliability": "Pod reliability settings (disruption budgets, spread, probes)",
  "database-high-availability": "Managed database high-availability settings",
  dependabot: "Dependabot ecosystems added by capabilities",
  "readme-local": "README instructions for running locally",
  "readme-sections": "README sections added by capabilities",
  "openapi-paths": "OpenAPI operations for the routes modules add",
  "openapi-schemas": "OpenAPI schemas those operations use",
  "openapi-components": "OpenAPI responses, parameters and security schemes modules add",
};

/** One-line purpose for directory-map entries, by project-relative path. */
export const PATH_PURPOSES: Readonly<Record<string, string>> = {
  "AGENTS.md": "Instructions for coding agents: commands, enforced rules, anchors",
  "ARCHITECTURE.md": "How the project is put together",
  "CLAUDE.md": "Points Claude Code at AGENTS.md",
  ".mcp.json": "MCP servers for a coding agent: praxis-docs and praxiflow",
  ".cursor": "The same MCP servers for Cursor",
  ".agents": "The same MCP servers for Antigravity",
  ".codex": "The same MCP servers for Codex",
  "README.md": "Setup and run steps",
  "DESIGN.md": "Design reference: tokens, type, components",
  "praxis.config.json": "The Praxis intent record: choices, Praxis version, resolved modules",
  "package.json": "Package scripts and dependencies",
  "pnpm-workspace.yaml": "pnpm workspace and build-script approvals",
  ".env.example": "Every environment variable the code reads, with safe defaults",
  ".gitignore": "Keeps .env, dependencies and build output out of Git",
  ".gitattributes": "Normalizes line endings to LF",
  ".github": "CI workflow and Dependabot configuration",
  ".dockerignore": "Keeps dependencies, build output and .env out of images",
  "docker-compose.yml": "Local container topology",
  "Dockerfile": "Production image",
  "Dockerfile.backend": "Backend image",
  "Dockerfile.frontend": "Frontend image",
  "nginx.conf": "Static-site server configuration for the frontend image",
  "vercel.json": "Vercel deployment settings",
  "netlify.toml": "Netlify build and deploy settings",
  "railway.json": "Railway deployment settings",
  "render.yaml": "Render blueprint",
  "eslint.config.js": "ESLint configuration (enforced by CI)",
  "eslint.config.mjs": "ESLint configuration (enforced by CI)",
  "tsconfig.json": "TypeScript configuration",
  "jsconfig.json": "Path aliases for JavaScript",
  "components.json": "shadcn/ui configuration",
  "next.config.mjs": "Next.js configuration",
  "next-env.d.ts": "Next.js type declarations (managed by Next.js)",
  "vite.config.ts": "Vite configuration",
  "vite.config.js": "Vite configuration",
  "astro.config.mjs": "Astro configuration",
  "angular.json": "Angular workspace configuration",
  "index.html": "HTML entry page",
  "env.d.ts": "Type declarations for environment variables",
  "postcss.config.mjs": "PostCSS configuration (Tailwind CSS)",
  "postcss.config.js": "PostCSS configuration (Tailwind CSS)",
  "vitest.config.mjs": "Vitest configuration",
  "vitest.config.ts": "Vitest configuration",
  "vitest.config.js": "Vitest configuration",
  "tsconfig.app.json": "TypeScript configuration for the app",
  "tsconfig.spec.json": "TypeScript configuration for tests",
  "tsconfig.node.json": "TypeScript configuration for build tooling",
  "NOTICE": "Attribution for bundled third-party assets",
  "frontend": "Frontend package",
  "backend": "Express API package",
  "src": "Application source",
  "src/server.ts": "Express entry point: app, middleware, startup and shutdown",
  "src/server.js": "Express entry point: app, middleware, startup and shutdown",
  "src/lib": "Integration helpers (environment, shutdown, clients)",
  "src/auth": "Authentication routes and middleware",
  "app": "Next.js App Router pages and layout",
  "components": "UI components",
  "lib": "Shared helpers, including the API client",
  "public": "Static assets served as-is",
  "test": "Tests",
  "tests": "Tests",
  "prisma": "Prisma schema and migrations",
  "prisma/schema.prisma": "Database schema",
  "prisma/migrations": "Committed database migrations",
  "manage.py": "Django administration and migrations",
  "pyproject.toml": "Python dependencies and tool settings (ruff, mypy, pytest)",
  "config": "Django project package: settings, URLs, ASGI/WSGI entry points",
  "config/settings": "Settings per environment",
  "config/urls.py": "Root URL configuration",
  "config/asgi.py": "ASGI entry point served by Gunicorn with Uvicorn workers",
  "core": "Core Django application: health views, middleware, capability modules",
  "docs": "Documentation",
  "docs/operations.md": "Operations runbook",
  "docs/agents": "Guides for working with coding agents (index: README.md)",
  ".claude": "Claude Code skills: web-design, brand, web-motion, threejs",
  "ops": "Configuration for supporting services",
  "k8s": "Kubernetes manifests",
  "infra": "Infrastructure as code",
  "infra/terraform": "Terraform for the selected cloud",
  "cmd": "Go entry points",
  "cmd/api/main.go": "API entry point: configuration, dependencies, server, signals",
  "cmd/worker": "Background worker entry point",
  "internal": "Go packages private to this module",
  "internal/config": "Configuration loading",
  "internal/httpserver": "Router, middleware and health routes",
  "internal/database": "Database pool",
  "db": "SQL migrations and sqlc queries",
  "db/migrations": "SQL migrations",
  "db/queries": "sqlc query definitions",
  "openapi": "OpenAPI description of the API",
  "go.mod": "Go module and dependencies",
  "sqlc.yaml": "sqlc code generation settings",
  "Makefile": "Developer tasks",
  "tools.go": "Pins Go tool dependencies",
};

/** What a module family contributes, by module id or id prefix. */
export function moduleSummary(id: string): string {
  const exact: Record<string, string> = {
    "base.workspace": "Workspace root: package boundaries and root scripts",
    "styling.tailwind-shadcn": "Tailwind CSS, shadcn/ui primitives, theme tokens and the starter DESIGN.md",
    "foundation.design": "Design and agent kit: skills in .claude/skills, agent guides in docs/agents, design decisions in DESIGN.md",
    "backend.express": "Express API: server entry point, environment and shutdown helpers, health route, smoke test, lint and CI",
    "database.postgres": "PostgreSQL through Prisma: schema, client lifecycle, migrations",
    "database.mongo": "MongoDB through Prisma: schema and client lifecycle (schema pushed with db:push)",
    "auth.self-hosted": "Email and password auth: register, login, JWT, requireAuth and a protected route",
    "auth.clerk": "Clerk authentication middleware and a protected route",
    "auth.supabase": "Supabase Auth: token verification middleware, a protected route and frontend client",
    "cache.redis": "Redis client, readiness check, cache route and disconnect hook",
    "cache.memcached": "Memcached client, readiness check, cache route and disconnect hook",
    "deployment.docker": "Dockerfiles and Docker Compose with database and cache services",
    "deployment.vercel": "Vercel deployment settings",
    "deployment.netlify": "Netlify build and deploy settings",
    "deployment.railway": "Railway deployment settings",
    "deployment.render": "Render blueprint",
    "pro.core": "Pro foundation: README, CI, Dependabot, operations runbook",
    "pro.django": "Django and DRF service: settings, health views, middleware, tests",
    "server.gin": "Go and Gin service: composition root, typed config, platform adapters, HTTP baseline, feature modules, migrations",
    "infra.compose": "Docker Compose topology for the API and the services capabilities need",
    "infra.kubernetes": "Kubernetes manifests for the API, migrations and dependencies",
    "infra.terraform.shared": "Shared Terraform structure",
    "infra.terraform.aws": "AWS Terraform",
    "infra.terraform.azure": "Azure Terraform",
    "infra.terraform.gcp": "Google Cloud Terraform",
  };
  if (exact[id]) return exact[id];
  if (id.startsWith("frontend.")) return `${FRAMEWORK_NAMES[id.slice(9)] ?? id.slice(9)} application: entry point, pages, test, lint and CI`;
  if (id.startsWith("ui.")) return `The ${id.slice(3)} landing-page template, its DESIGN.md and theme tokens`;
  if (id.startsWith("pro.capability.")) return `The ${id.slice(15)} capability`;
  return id;
}

export const FRAMEWORK_NAMES: Readonly<Record<string, string>> = {
  next: "Next.js",
  vite: "Vite (React)",
  vue: "Vue",
  astro: "Astro",
  angular: "Angular",
};

/**
 * Which Praxis architecture page documents each module family. Mirrors
 * docs/template-context.json (moduleFamilies -> bundles -> pages), which is
 * not shipped in the npm package; tests/agentDocs checks they agree.
 */
export const MODULE_FAMILY_PAGES: ReadonlyArray<readonly [prefix: string, page: string]> = [
  ["frontend.", "docs/standard-frontend-architecture.md"],
  ["styling.", "docs/ui-templates.md"],
  ["ui.", "docs/ui-templates.md"],
  ["backend.", "docs/express-architecture.md"],
  ["server.express", "docs/express-architecture.md"],
  ["server.django", "docs/django-architecture.md"],
  ["foundation.core", "docs/agent-foundation.md"],
  ["foundation.design", "docs/design-kit.md"],
  ["base.", "docs/fullstack-architecture.md"],
  ["database.", "docs/express-architecture.md"],
  ["auth.", "docs/express-architecture.md"],
  ["cache.", "docs/express-architecture.md"],
  ["deployment.docker", "docs/compose-architecture.md"],
  ["deployment.", "docs/project-shapes.md"],
  ["server.gin", "docs/gin-architecture.md"],
  ["infra.compose", "docs/compose-architecture.md"],
  ["infra.kubernetes", "docs/kubernetes-architecture.md"],
  ["infra.terraform.shared", "docs/terraform-architecture.md"],
  ["infra.terraform.aws", "docs/terraform-architecture.md"],
  ["infra.terraform.azure", "docs/terraform-architecture.md"],
  ["infra.terraform.gcp", "docs/terraform-architecture.md"],
  ["pro.capability.", "docs/capability-architecture.md"],
  ["serverless.supabase", "docs/serverless-architecture.md"],
  ["serverless.convex", "docs/serverless-architecture.md"],
];

export const WIKI_BASE_URL = "https://github.com/sidhxntt/Praxis/wiki";

/** docs/express-architecture.md -> https://github.com/.../wiki/Express-Architecture */
export function wikiUrl(page: string): string {
  const base = page.replace(/^docs\//, "").replace(/\.md$/, "");
  const name = base
    .split("-")
    .map((part) => (part === "ui" ? "UI" : part.charAt(0).toUpperCase() + part.slice(1)))
    .join("-");
  return `${WIKI_BASE_URL}/${name}`;
}

export function pageForModule(id: string): string | undefined {
  return MODULE_FAMILY_PAGES.find(([prefix]) => id.startsWith(prefix))?.[1];
}
