/**
 * Stack descriptors: what Praxis knows about each server stack (spec 5.1–5.3,
 * 5.5) and serverless platform (spec 6; serverless reference patterns 1.2,
 * 3.2, 3.3). The architecture record is built from these tables, and the
 * agent files, folder notes and enforcement configs are written from the
 * record. Change a layout here, once.
 */
import {
  BackendKind,
  EnforcementInfo,
  FolderNote,
  GeneratorId,
  Language,
  ModuleRules,
  NodePackageManager,
  ServerlessPlatform,
  ServerStack,
} from "./types";

export interface LayerDescriptor {
  id: string;
  description: string;
  paths: string[];
  mayImport: string[];
  generators: GeneratorId[];
  /** What belongs in this layer (folder notes, explain). */
  belongs: string[];
  /** What does not belong here, and where it goes instead. */
  avoid: string[];
}

export interface GeneratorDescriptor {
  /** Arguments after `praxiflow add`. */
  usage: string;
  writes: string;
  /** The generator is offered only when one of these capabilities is selected. */
  requiresAnyCapability?: string[];
}

export interface StackDescriptor {
  kind: BackendKind;
  architecture: "server" | "serverless";
  /** Display name, e.g. "TypeScript + Express". */
  name: string;
  language: Language;
  layers: LayerDescriptor[];
  moduleRules: ModuleRules;
  contracts: Record<string, string>;
  anchors: Record<string, string[]>;
  envAccess: string[];
  /**
   * Files a capability adds outside every layer's globs. The record puts each in
   * its layer (and, with readsEnvironment, in envAccess) only when the project
   * has the capability, so other projects' records do not name it.
   */
  capabilityFiles?: Array<{ capability: string; layer: string; path: string; readsEnvironment?: boolean }>;
  tests: string[];
  sources: { include: string[]; exclude: string[] };
  folderNotes: FolderNote[];
  enforcement: Omit<EnforcementInfo, "command"> & { command: (packageManager: NodePackageManager) => string };
  /** Standard commands, run from the backend folder (verify is added by the record builder). */
  commands: (packageManager: NodePackageManager) => Record<string, string>;
  /**
   * What a capability adds to the record when it is selected: the anchors of
   * the files it writes, the entry points that may read the environment (a
   * worker is its process's composition root) and its commands. Applied in
   * the record's capability order.
   */
  capabilityAdditions?: Readonly<Record<string, CapabilityAdditions>>;
  generators: Partial<Record<GeneratorId, GeneratorDescriptor>>;
  /** The folder tree for ARCHITECTURE.md, relative to the backend folder. */
  tree: string[];
  /** Stack-specific rules for AGENTS.md and ARCHITECTURE.md. */
  rules: string[];
  /** Which of `rules`, by position, a check enforces (verify, doctor or the generated CI). The others are guidance, some checked in part. */
  checkedRules: number[];
}

export interface CapabilityAdditions {
  anchors?: Record<string, string[]>;
  envAccess?: string[];
  commands?: (packageManager: NodePackageManager) => Record<string, string>;
}

/** The file name of every folder note (spec 10.5). */
export const FOLDER_NOTE_FILE = "README.md";

const run = (packageManager: NodePackageManager, script: string) => `${packageManager} run ${script}`;

const SERVER_GENERATORS = (stack: ServerStack): Partial<Record<GeneratorId, GeneratorDescriptor>> => {
  const files = {
    express: "routes, service, repository, schemas, errors and a test",
    django: "views, services, repositories, serializers, models, errors and tests",
    gin: "handler, service, repository, DTOs, errors and tests",
  }[stack];
  return {
    resource: {
      usage: 'resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]',
      writes: `a feature module (${files}), the model and a migration, the OpenAPI paths and schemas, the route registration at the routes anchor, and the record's features`,
    },
    endpoint: {
      usage: "endpoint <module> <METHOD> <path>",
      writes: "a handler, a service function, a request/response schema, the OpenAPI entry and a test in an existing module",
    },
    job: {
      usage: 'job <module> <name> [--schedule "0 3 * * *"]',
      writes: "a task in the module's jobs file, its worker registration and a test",
      requiresAnyCapability: ["background-jobs", "scheduled-jobs"],
    },
    migration: {
      usage: "migration <name>",
      writes: "an empty migration in the stack's migration tool",
    },
  };
};

const EXPRESS: StackDescriptor = {
  kind: "express",
  architecture: "server",
  name: "TypeScript + Express",
  language: "typescript",
  layers: [
    {
      id: "root",
      description: "Composition root: loads config, starts platform adapters in order, builds the app, mounts module routers and registers shutdown. The only place modules are wired together.",
      paths: ["src/server.ts", "src/app.ts", "src/http/router.ts"],
      mayImport: ["*"],
      generators: [],
      belongs: ["Wiring: the order adapters start in, middleware order, which routers are mounted where."],
      avoid: ["Business logic (it belongs in a module's service)."],
    },
    {
      id: "config",
      description: "Reads and validates the environment once, at startup, into a typed object (zod). Fails fast with the key name; production refuses unsafe defaults.",
      paths: ["src/config/**"],
      mayImport: [],
      generators: [],
      belongs: ["The typed config object and its validation.", "Production guards (signing key length, CORS, debug)."],
      avoid: ["Reading process.env anywhere else: pass config values in instead.", "Imports from any other layer."],
    },
    {
      id: "platform",
      description: "Adapters to the outside world (database, cache, queue, mailer, storage, logger, locks, idempotency). Each has start() and stop() and registers with the lifecycle. No business logic.",
      paths: ["src/platform/**"],
      mayImport: ["config"],
      generators: [],
      belongs: ["One adapter per external system, with start() and stop().", "The lifecycle registry (start in order, stop in reverse)."],
      avoid: ["Business rules or feature types.", "Imports from modules, http or jobs."],
    },
    {
      id: "http",
      description: "Middleware stack, error mapping to the error envelope, and the health endpoints. No business logic.",
      paths: ["src/http/**"],
      mayImport: ["config", "platform"],
      generators: [],
      belongs: ["Middleware (request id, access log, security headers, CORS, limits, rate limit, idempotency, auth).", "The AppError hierarchy and the error handler.", "/api/v1/health/{live,ready,startup}."],
      avoid: ["Feature routes (they belong in src/modules/<feature>/routes.ts).", "Imports from modules: router.ts, the one file that mounts them, belongs to the composition root."],
    },
    {
      id: "modules",
      description: "Feature slices. Each owns its routes, service, repository, schemas, errors, jobs and tests, and exposes a public entry (index.ts).",
      paths: ["src/modules/*/**"],
      mayImport: ["config", "platform", "http", "modules:public"],
      generators: ["resource", "endpoint", "job"],
      belongs: ["One folder per feature: routes.ts → service.ts → repository.ts, plus schemas.ts, errors.ts, jobs.ts and tests.", "index.ts: the only file other modules may import."],
      avoid: ["Importing another module's files other than its index.ts.", "Database access outside repository.ts.", "Reading process.env."],
    },
    {
      id: "jobs",
      description: "Worker and scheduler entry points that run tasks the modules define.",
      paths: ["src/jobs/**"],
      mayImport: ["config", "platform", "modules:public"],
      generators: [],
      belongs: ["worker.ts and scheduler.ts entry points."],
      avoid: ["Task logic (it belongs in the owning module's jobs.ts)."],
    },
    {
      id: "db",
      description: "The Prisma schema, migrations and seed script.",
      paths: ["prisma/**"],
      mayImport: ["config", "platform"],
      generators: ["migration"],
      belongs: ["schema.prisma, migrations/ and seed.ts."],
      avoid: ["Editing a migration that may have been applied: add a new one."],
    },
    {
      id: "tests",
      description: "Integration and contract tests (real database in CI).",
      paths: ["test/**"],
      mayImport: ["*"],
      generators: [],
      belongs: ["Integration, contract and health tests."],
      avoid: ["Unit tests of one module (they live beside the module)."],
    },
  ],
  moduleRules: {
    layer: "modules",
    root: "src/modules",
    exclude: [],
    publicEntry: "index.ts",
    publicFiles: ["index.ts"],
    internal: ["repository.ts", "schemas.ts", "errors.ts"],
    flow: [["routes.ts"], ["service.ts"], ["repository.ts"]],
    dataAccess: { allowedIn: ["repository.ts"], targets: ["src/platform/database.ts", "src/generated/**", "@prisma/client"] },
    tests: ["**/*.test.ts"],
  },
  contracts: {
    openapi: "openapi/openapi.yaml",
    database: "prisma/schema.prisma",
    migrations: "prisma/migrations",
  },
  // The anchors server.express ships, in file order. src/server.ts registers
  // capability middleware (src/app.ts fixes the order and has no anchors);
  // src/config/index.ts takes a capability's variables (config), its AppConfig
  // field (config-shape) and value (config-values); test/support/env.ts its test value.
  anchors: {
    "src/server.ts": ["imports", "config", "platform", "middleware", "shutdown", "startup"],
    "src/config/index.ts": ["config-shape", "config", "config-values"],
    "src/http/router.ts": ["imports", "routes"],
    "prisma/schema.prisma": ["models"],
    "openapi/openapi.yaml": ["openapi-paths", "openapi-schemas", "openapi-components"],
    "test/support/env.ts": ["config"],
  },
  envAccess: ["src/config/**", "src/server.ts"],
  // opentelemetry's preload: Node loads it with --import before src/server.ts, so the SDK
  // patches Express, http and pg before the app imports them. It reads the same typed config.
  capabilityFiles: [{ capability: "opentelemetry", layer: "root", path: "src/instrumentation.ts", readsEnvironment: true }],
  tests: ["**/*.test.ts", "test/**"],
  sources: { include: ["src/**/*.ts", "prisma/**/*.ts", "test/**/*.ts"], exclude: ["**/*.d.ts", "src/generated/**"] },
  folderNotes: [
    { path: "src/modules/README.md", layer: "modules" },
    { path: "src/platform/README.md", layer: "platform" },
    { path: "src/http/README.md", layer: "http" },
  ],
  enforcement: {
    tool: "dependency-cruiser",
    packages: { "dependency-cruiser": "18.9.1" },
    config: ".dependency-cruiser.cjs",
    command: (pm) => run(pm, "lint:architecture"),
  },
  commands: (pm) => ({
    dev: run(pm, "dev"),
    test: run(pm, "test"),
    lint: run(pm, "lint"),
    typecheck: run(pm, "typecheck"),
    architecture: run(pm, "lint:architecture"),
    migrate: run(pm, "migrate"),
  }),
  capabilityAdditions: {
    // src/jobs/worker.ts and scheduler.ts are the composition roots of their processes;
    // the job generator wires jobs in at their anchors (spec 17, job contract).
    "background-jobs": {
      anchors: { "src/jobs/worker.ts": ["imports", "platform", "jobs"] },
      envAccess: ["src/jobs/worker.ts"],
      commands: (pm) => ({ worker: run(pm, "worker") }),
    },
    "scheduled-jobs": {
      anchors: { "src/jobs/scheduler.ts": ["imports", "platform", "schedules"] },
      envAccess: ["src/jobs/scheduler.ts"],
      commands: (pm) => ({ scheduler: run(pm, "scheduler") }),
    },
    "seed-data": {
      anchors: { "prisma/seed.ts": ["imports", "seed"] },
      envAccess: ["prisma/seed.ts"],
      commands: (pm) => ({ seed: run(pm, "seed") }),
    },
  },
  generators: SERVER_GENERATORS("express"),
  tree: [
    "src/",
    "├── server.ts           composition root",
    "├── app.ts              createApp(deps); tests import it with START_SERVER=false",
    "├── config/index.ts     loadConfig(): typed, validated",
    "├── platform/           adapters: lifecycle, logger, database, locks, idempotency, …",
    "├── http/               middleware, errors, health, router (mounts modules)",
    "├── modules/<feature>/  index.ts, routes.ts, service.ts, repository.ts, schemas.ts, errors.ts, jobs.ts, tests",
    "└── jobs/               worker.ts, scheduler.ts",
    "prisma/                 schema.prisma, migrations/, seed.ts",
    "openapi/openapi.yaml    the API contract",
    "test/                   integration and contract tests",
  ],
  rules: [
    "Routes are transport only: parse, validate with the module's zod schemas, call the service, map the result.",
    "Register adapters with the lifecycle in src/platform/lifecycle.ts; never connect a client at import time.",
    "Tests import the app with START_SERVER=false and need no running services for unit tests.",
  ],
  checkedRules: [],
};

const DJANGO: StackDescriptor = {
  kind: "django",
  architecture: "server",
  name: "Python + Django REST Framework",
  language: "python",
  layers: [
    {
      id: "root",
      description: "Composition root: settings, the root URLconf, the ASGI/WSGI entry points, the platform wiring (config/runtime.py), Gunicorn's and Celery's configuration. The only place modules are wired together.",
      paths: ["config/**", "manage.py"],
      mayImport: ["*"],
      generators: [],
      belongs: ["Settings per environment, urls.py (mounts every module's urls.py), asgi.py/wsgi.py, runtime.py (which adapters start, in order), gunicorn.py, celery.py."],
      avoid: ["Business logic (it belongs in a module's services.py)."],
    },
    {
      id: "config",
      description: "The typed configuration: reads and validates the environment once (load_config), with production guards. Fails fast with the key name.",
      paths: ["core/config.py"],
      mayImport: [],
      generators: [],
      belongs: ["AppConfig, load_config() and the production guards (secret length, CORS, debug, placeholders)."],
      avoid: ["Reading os.environ anywhere else: settings pass typed values in.", "Imports from any other layer."],
    },
    {
      id: "platform",
      description: "Adapters to the outside world (database, locks, idempotency, logging, cache, queue, mailer, storage, telemetry) and the lifecycle registry. Each adapter has start() and stop(). No business logic.",
      paths: ["core/platform/**"],
      mayImport: ["config"],
      generators: [],
      belongs: ["One adapter module per external system, with start() and stop().", "lifecycle.py: start in order, stop in reverse, memoised, with a time limit."],
      avoid: ["Business rules or feature types.", "Imports from modules or core.http."],
    },
    {
      id: "http",
      description: "Middleware (request ID, access log, security headers, rate limits, body limit, Idempotency-Key), the error envelope (errors.py), cursor pagination and the health probes. No business logic.",
      paths: ["core/http/**"],
      mayImport: ["config", "platform"],
      generators: [],
      belongs: ["middleware.py, errors.py (AppError and the DRF exception handler), pagination.py, health.py."],
      avoid: ["Feature views (they belong in modules/<feature>/views.py).", "Imports from modules."],
    },
    {
      id: "tooling",
      description: "The core Django app shell: apps.py, its migrations (idempotency_keys) and management commands.",
      paths: ["core/__init__.py", "core/apps.py", "core/migrations/**", "core/management/**", "modules/__init__.py"],
      mayImport: ["*"],
      generators: [],
      belongs: ["apps.py, core/migrations, and management commands such as openapi."],
      avoid: ["Runtime code (use config, platform or http)."],
    },
    {
      id: "modules",
      description: "Feature slices, each a Django app: views (transport), services, repositories, serializers, models, errors, tasks, migrations and tests, with a public entry (__init__.py and api.py).",
      paths: ["modules/*/**"],
      mayImport: ["config", "platform", "http", "modules:public"],
      generators: ["resource", "endpoint", "job"],
      belongs: ["One Django app per feature: views.py → services.py → repositories.py, plus serializers.py, models.py, errors.py, tasks.py, urls.py, migrations/ and tests/.", "__init__.py and api.py: the only files other modules may import."],
      avoid: ["Queries in views: views call services, services call repositories.", "Importing another module's files other than __init__.py and api.py.", "Reading os.environ."],
    },
    {
      id: "tests",
      description: "Project-level tests (health, contract, the http layer, integration against PostgreSQL).",
      paths: ["tests/**"],
      mayImport: ["*"],
      generators: [],
      belongs: ["Health, contract, http and cross-module integration tests."],
      avoid: ["Unit tests of one module (they live in the module's tests/)."],
    },
  ],
  moduleRules: {
    layer: "modules",
    root: "modules",
    exclude: [],
    publicEntry: "__init__.py",
    publicFiles: ["__init__.py", "api.py"],
    internal: ["repositories.py", "serializers.py", "models.py", "errors.py"],
    flow: [["views.py"], ["services.py"], ["repositories.py"]],
    dataAccess: { allowedIn: ["repositories.py", "models.py"], targets: ["models.py"] },
    tests: ["tests/**/test_*.py", "test_*.py", "tests.py"],
  },
  contracts: {
    openapi: "openapi/openapi.yaml",
    migrations: "modules/*/migrations",
  },
  // The anchors server.django ships, in file order. config/runtime.py registers adapters and
  // readiness checks (platform); config/asgi.py runs startup and shutdown code.
  anchors: {
    "config/settings/base.py": ["imports", "installed-apps", "middleware-before", "middleware", "settings"],
    "config/runtime.py": ["imports", "platform"],
    "config/asgi.py": ["imports", "config", "startup", "shutdown"],
    "config/wsgi.py": ["imports", "config"],
    "config/urls.py": ["imports", "routes"],
    "pyproject.toml": ["dependencies", "dev-dependencies", "mypy-overrides"],
  },
  envAccess: ["config/**", "core/config.py", "manage.py"],
  tests: ["tests/**", "**/tests/**", "**/test_*.py", "**/conftest.py"],
  sources: { include: ["**/*.py"], exclude: [".venv/**", "venv/**", "**/__pycache__/**"] },
  folderNotes: [
    { path: "modules/README.md", layer: "modules" },
    { path: "core/platform/README.md", layer: "platform" },
    { path: "core/http/README.md", layer: "http" },
  ],
  enforcement: {
    tool: "import-linter",
    packages: { "import-linter": "2.18" },
    config: "pyproject.toml",
    command: () => "pdm run architecture",
  },
  commands: () => ({
    dev: "pdm run dev",
    test: "pdm run test",
    "test:integration": "pdm run test-integration",
    format: "pdm run format-check",
    lint: "pdm run lint",
    typecheck: "pdm run typecheck",
    architecture: "pdm run architecture",
    contract: "pdm run schema-check",
    migrate: "pdm run migrate",
  }),
  capabilityAdditions: {
    // config/celery.py is the worker's composition root; tasks live in the owning module's tasks.py.
    "background-jobs": {
      anchors: { "config/celery.py": ["imports", "platform"] },
      commands: () => ({ worker: "pdm run celery -A config worker --loglevel INFO" }),
    },
    "scheduled-jobs": {
      commands: () => ({ scheduler: "pdm run celery -A config beat --loglevel INFO" }),
    },
    "seed-data": {
      commands: () => ({ seed: "pdm run python manage.py seed" }),
    },
  },
  generators: SERVER_GENERATORS("django"),
  tree: [
    "config/                 composition root: settings/, urls.py, asgi.py, wsgi.py, runtime.py, gunicorn.py",
    "core/",
    "├── config.py           typed config: load_config(), production guards",
    "├── platform/           adapters: lifecycle, database, locks, idempotency, logging, …",
    "├── http/               middleware, errors.py (error envelope), pagination.py, health.py",
    "├── migrations/         idempotency_keys",
    "└── management/         management commands (openapi)",
    "modules/<feature>/      Django app: __init__.py, api.py, views.py, services.py, repositories.py,",
    "                        serializers.py, models.py, errors.py, urls.py, tasks.py, migrations/, tests/",
    "openapi/openapi.yaml    the API contract (generated from the views; checked by pdm run schema-check)",
    "tests/                  health, contract, http and integration tests",
  ],
  rules: [
    "The foundation packages live inside core/ (core.platform, core.http) so they never shadow Python's own http and platform modules.",
    "Settings are the typed config: adapters read django.conf.settings (APP_CONFIG and the values settings derive), never os.environ.",
    "Every schema change is a migration in the owning module, committed with the model change; the web process never migrates (pdm run migrate does).",
    "pdm.lock is committed: dependencies install exactly as pdm.lock pins them (pdm install --check, in the image and in CI); after changing pyproject.toml, run `pdm lock` and commit both files.",
    "Views are transport only (parse with serializers, call the service, map the result); permission and domain policy live in services, data access in repositories.",
  ],
  checkedRules: [1, 2, 3],
};

/** Tools the Gin commands run with `go run <module>@<version>`, so nothing needs installing. */
export const GIN_TOOLS = {
  golangciLint: "github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.16.0",
  goArchLint: "github.com/fe3dback/go-arch-lint@v1.19.3",
} as const;

const GIN: StackDescriptor = {
  kind: "gin",
  architecture: "server",
  name: "Go + Gin",
  language: "go",
  layers: [
    {
      id: "root",
      description: "Composition root: cmd/api loads config, registers platform adapters with the lifecycle in order, builds the router, mounts module routes (routes.go) and handles signals; cmd/migrate applies the migrations. The only place modules are wired together.",
      paths: ["cmd/api/**", "cmd/migrate/**"],
      mayImport: ["*"],
      generators: [],
      belongs: ["main.go (startup and shutdown order), routes.go (the module dependencies and route registration), cmd/migrate/main.go."],
      avoid: ["Business logic (it belongs in a module's service.go)."],
    },
    {
      id: "config",
      description: "Reads and validates the environment once into a typed Config struct. Fails fast with the variable's name; production refuses unsafe defaults.",
      paths: ["internal/config/**"],
      mayImport: [],
      generators: [],
      belongs: ["The Config struct, Load(getenv) and its validation.", "Production guards (secret length, placeholders, CORS, debug logging)."],
      avoid: ["os.Getenv anywhere else: pass config values in instead.", "Imports from any other internal package."],
    },
    {
      id: "platform",
      description: "Adapters to the outside world (database, cache, queue, mailer, storage, logger, locks, idempotency), one package each under internal/platform/<adapter>, and the lifecycle (ordered Start/Stop with a context). No business logic.",
      paths: ["internal/platform/**"],
      mayImport: ["config"],
      generators: [],
      belongs: ["One package per external system with Name, Start and Stop.", "internal/platform/lifecycle: start in order, stop in reverse, each within a timeout."],
      avoid: ["Business rules or feature types.", "Imports from modules or http."],
    },
    {
      id: "http",
      description: "The Gin engine, middleware (request ID, access log, security headers, CORS, rate limits, body limit, Idempotency-Key), the error envelope and the health probes. No business logic.",
      paths: ["internal/http/**"],
      mayImport: ["config", "platform"],
      generators: [],
      belongs: ["server.go (the engine and middleware order), errors.go (the envelope), health.go, validation.go, pagination.go."],
      avoid: ["Feature handlers (they belong in internal/modules/<feature>/handler.go).", "Imports from modules: cmd/api mounts them."],
    },
    {
      id: "modules",
      description: "Feature slices, one Go package each: handler (transport), service (business logic), repository (data access), DTOs, errors, jobs and tests. Other modules use only its exported identifiers.",
      paths: ["internal/modules/*/**"],
      mayImport: ["config", "platform", "http", "modules:public"],
      generators: ["resource", "endpoint", "job"],
      belongs: ["handler.go → service.go → repository.go, plus dto.go, errors.go, jobs.go and *_test.go.", "module.go: Register (the routes) and the exported service API other modules may call."],
      avoid: ["Queries outside repository.go.", "Exporting repository types: other modules call the exported service API.", "os.Getenv."],
    },
    {
      id: "jobs",
      description: "Worker, scheduler and seed entry points that run tasks the modules define.",
      paths: ["cmd/worker/**", "cmd/scheduler/**", "cmd/seed/**"],
      mayImport: ["config", "platform", "modules:public", "db"],
      generators: [],
      belongs: ["cmd/worker/main.go, cmd/scheduler/main.go and cmd/seed/main.go."],
      avoid: ["Task logic (it belongs in the owning module's jobs.go)."],
    },
    {
      id: "db",
      description: "SQL migrations (db/migrations, golang-migrate file names), embedded into cmd/migrate by db/migrations.go.",
      paths: ["db/**"],
      mayImport: [],
      generators: ["migration"],
      belongs: ["db/migrations/<version>_<name>.up.sql and .down.sql."],
      avoid: ["Editing an applied migration: add a new one (praxiflow add migration <name>)."],
    },
  ],
  moduleRules: {
    layer: "modules",
    root: "internal/modules",
    exclude: [],
    publicEntry: null,
    publicFiles: [],
    internal: ["repository.go"],
    flow: [["handler.go"], ["service.go"], ["repository.go"]],
    dataAccess: { allowedIn: ["repository.go"], targets: ["github.com/jackc/pgx/v5", "internal/platform/database"] },
    tests: ["*_test.go"],
  },
  contracts: {
    openapi: "openapi/openapi.yaml",
    migrations: "db/migrations",
  },
  // The anchors server.gin ships, in file order. cmd/api/main.go wires capability
  // adapters (platform) and middleware; routes.go takes the modules' dependencies
  // and their Register calls; internal/config/config.go a capability's Config field
  // (config-shape) and its loading (config); openapi_test.go its test values.
  anchors: {
    "cmd/api/main.go": ["imports", "config", "platform", "shutdown", "startup"],
    "cmd/api/routes.go": ["imports", "module-dependencies", "routes"],
    "cmd/api/openapi_test.go": ["config"],
    "internal/config/config.go": ["config-shape", "config"],
    "internal/config/config_test.go": ["config"],
    "internal/http/server.go": ["imports", "middleware-first", "middleware"],
    "go.mod": ["dependencies"],
    "openapi/openapi.yaml": ["openapi-paths", "openapi-schemas", "openapi-responses", "openapi-components"],
  },
  envAccess: ["internal/config/**", "cmd/**"],
  tests: ["**/*_test.go"],
  sources: { include: ["**/*.go"], exclude: ["vendor/**", "praxisprobe/**"] },
  folderNotes: [
    { path: "internal/modules/README.md", layer: "modules" },
    { path: "internal/platform/README.md", layer: "platform" },
    { path: "internal/http/README.md", layer: "http" },
  ],
  enforcement: {
    tool: "go-arch-lint",
    packages: { "github.com/fe3dback/go-arch-lint": "v1.19.3" },
    config: ".go-arch-lint.yml",
    command: () => `go run ${GIN_TOOLS.goArchLint} check`,
  },
  commands: () => ({
    dev: "go run ./cmd/api",
    test: "go test -race ./...",
    "test:integration": "go test -race -tags integration ./...",
    lint: `go run ${GIN_TOOLS.golangciLint} run`,
    typecheck: "go vet ./... && go vet -tags integration ./...",
    architecture: `go run ${GIN_TOOLS.goArchLint} check`,
    contract: "go test -run 'TestOpenAPIDescribesEveryRoute|TestEveryRouteIsUnderTheAPIPrefix' ./cmd/api",
    migrate: "go run ./cmd/migrate",
  }),
  capabilityAdditions: {
    // cmd/worker and cmd/scheduler are the composition roots of their processes; the
    // job generator wires jobs in at their anchors.
    "background-jobs": {
      anchors: { "cmd/worker/main.go": ["imports", "platform", "jobs"] },
      commands: () => ({ worker: "go run ./cmd/worker" }),
    },
    "scheduled-jobs": {
      anchors: { "cmd/scheduler/main.go": ["imports", "schedules"] },
      commands: () => ({ scheduler: "go run ./cmd/scheduler" }),
    },
    "seed-data": {
      commands: () => ({ seed: "go run ./cmd/seed" }),
    },
  },
  generators: SERVER_GENERATORS("gin"),
  tree: [
    "cmd/",
    "├── api/                composition root: main.go (lifecycle, shutdown), routes.go (mounts modules)",
    "├── migrate/            applies db/migrations, then exits (never at API start)",
    "└── worker/ scheduler/ seed/   process entry points the capabilities add",
    "internal/",
    "├── config/             typed Config, Load(getenv), production guards",
    "├── platform/<adapter>/ lifecycle, logger, database, locks, idempotency, …",
    "├── http/               server.go (middleware order), errors.go, health.go, validation.go, pagination.go",
    "└── modules/<feature>/  module.go, handler.go, service.go, repository.go, dto.go, errors.go, jobs.go, *_test.go",
    "db/migrations/          SQL migrations (embedded into cmd/migrate)",
    "openapi/openapi.yaml    the API contract",
  ],
  rules: [
    "Wire implementations explicitly in cmd/api; there is no container or plugin discovery.",
    "Handlers are transport only: bind with httpx.BindJSON, call the service, map the result; return errors with httpx.Fail.",
    "Register adapters with the lifecycle (internal/platform/lifecycle); never connect a client in a constructor or at package init.",
    "Every schema change is a new file in db/migrations (praxiflow add migration); cmd/migrate applies it, never the API.",
  ],
  checkedRules: [],
};

const CONVEX: StackDescriptor = {
  kind: "convex",
  architecture: "serverless",
  name: "Convex",
  language: "typescript",
  layers: [
    {
      id: "generated",
      description: "Convex-owned generated code (api, server, dataModel). Never edited by hand.",
      paths: ["convex/_generated/**"],
      mayImport: [],
      generators: [],
      belongs: ["Output of npx convex codegen."],
      avoid: ["Hand edits."],
    },
    {
      id: "shared",
      description: "Code every feature may import: typed config, the error envelope, auth helpers, logging, the rate limiter and idempotency. Nothing here imports a feature.",
      paths: ["convex/_shared/**"],
      mayImport: ["generated"],
      generators: [],
      belongs: ["config.ts, http.ts, auth.ts, errors.ts, observability.ts, rateLimit.ts, idempotency.ts."],
      avoid: ["Feature logic.", "Imports from a feature folder."],
    },
    {
      id: "schema",
      description: "Tables, indexes and validators: the data contract.",
      paths: ["convex/schema.ts"],
      mayImport: ["shared"],
      generators: ["resource"],
      belongs: ["Every table with an index for every query path."],
      avoid: ["Logic."],
    },
    {
      id: "config",
      description: "Platform configuration: the auth provider and app configuration.",
      paths: ["convex/auth.config.ts", "convex/convex.config.ts"],
      mayImport: [],
      generators: [],
      belongs: ["auth.config.ts and convex.config.ts."],
      avoid: ["Logic."],
    },
    {
      id: "http",
      description: "HTTP actions: /health and webhooks. Each route verifies its caller before anything else.",
      paths: ["convex/http.ts"],
      mayImport: ["generated", "shared", "modules:public"],
      generators: ["function"],
      belongs: ["http.route(...) registrations, each with an @praxis:auth marker."],
      avoid: ["Data access: call an internal mutation."],
    },
    {
      id: "crons",
      description: "Scheduled work (the mirror of pg_cron).",
      paths: ["convex/crons.ts"],
      mayImport: ["generated"],
      generators: ["job"],
      belongs: ["cron registrations that call internal functions."],
      avoid: ["Logic: schedule an internal function instead."],
    },
    {
      id: "modules",
      description: "Feature folders: queries, mutations and actions (transport), internal functions (the service-role surface), handler.ts (the only data access) and tests.",
      paths: ["convex/*/**/*"],
      mayImport: ["generated", "shared", "schema", "modules:public"],
      generators: ["resource", "function", "internal", "job", "migration"],
      belongs: ["queries.ts, mutations.ts, actions.ts, internal.ts → handler.ts, and handler.test.ts."],
      avoid: ["ctx.db outside handler.ts.", "Importing another feature's files other than its handler.ts.", "Public functions without validators, an @praxis:auth marker and an auth helper call."],
    },
    {
      id: "tests",
      description: "Foundation tests (the mirror of the pgTAP foundation suite) and convex/test.setup.ts, the module list convex-test loads.",
      paths: ["tests/**", "convex/test.setup.ts"],
      mayImport: ["*"],
      generators: [],
      belongs: ["foundation.test.ts."],
      avoid: ["Feature tests (they live beside the feature)."],
    },
  ],
  moduleRules: {
    layer: "modules",
    root: "convex",
    exclude: ["_generated", "_shared"],
    publicEntry: "handler.ts",
    publicFiles: ["handler.ts"],
    internal: ["queries.ts", "mutations.ts", "actions.ts", "internal.ts"],
    flow: [["queries.ts", "mutations.ts", "actions.ts", "internal.ts"], ["handler.ts"]],
    dataAccess: { allowedIn: ["handler.ts"], targets: ["ctx.db"] },
    tests: ["**/*.test.ts"],
  },
  contracts: {
    schema: "convex/schema.ts",
    api: "convex/_generated/api.d.ts",
    changes: "convex/CHANGES.md",
  },
  // The generators merge imports themselves, so only the insertion points are anchors.
  anchors: {
    "convex/schema.ts": ["tables"],
    "convex/http.ts": ["routes"],
    "convex/crons.ts": ["crons"],
    "convex/convex.config.ts": ["env"],
  },
  envAccess: ["convex/_shared/config.ts", "convex/auth.config.ts", "convex/convex.config.ts"],
  tests: ["**/*.test.ts", "tests/**"],
  sources: { include: ["convex/**/*.ts", "tests/**/*.ts"], exclude: ["**/*.d.ts"] },
  folderNotes: [
    { path: "convex/README.md", layer: "modules" },
    { path: "convex/_shared/README.md", layer: "shared" },
  ],
  enforcement: {
    tool: "eslint",
    packages: { "@convex-dev/eslint-plugin": "6.0.1" },
    config: "eslint.architecture.mjs",
    command: (pm) => run(pm, "lint"),
  },
  commands: (pm) => ({
    dev: run(pm, "dev"),
    test: run(pm, "test"),
    lint: run(pm, "lint"),
    typecheck: run(pm, "typecheck"),
    types: run(pm, "types"),
    "deploy:check": run(pm, "deploy:check"),
    deploy: run(pm, "deploy"),
  }),
  generators: {
    resource: {
      usage: 'resource <name> [--fields "title:string,price:number"]',
      writes: "the table and its indexes in schema.ts, <name>/{queries,mutations,internal,handler}.ts, handler.test.ts (owner CRUD, stranger refused, unauthenticated refused) and the record's features",
    },
    function: {
      usage: "function <feature> <name> --auth user|webhook|public|operator [--kind query|mutation|action|http]",
      writes: "the function with its @praxis:auth marker, validators and auth helper, its handler function, a test and its env names in .env.example",
    },
    internal: {
      usage: "internal <feature> <name>",
      writes: "an internal function and a test that clients cannot reach it",
    },
    job: {
      usage: 'job <feature> <name> --schedule "0 3 * * *"',
      writes: "an internal function and its crons.ts entry",
      requiresAnyCapability: ["scheduled-jobs", "background-jobs"],
    },
    migration: {
      usage: "migration <name>",
      writes: "a convex/CHANGES.md entry and a migration function stub",
    },
  },
  tree: [
    "convex/",
    "├── schema.ts           tables, indexes, validators (the data contract)",
    "├── _shared/            config, http, auth, errors, observability, rateLimit, idempotency",
    "├── <feature>/          queries.ts, mutations.ts, actions.ts, internal.ts → handler.ts, handler.test.ts",
    "├── http.ts             HTTP actions: /health, webhooks",
    "├── crons.ts            scheduled work",
    "├── auth.config.ts      auth provider",
    "└── _generated/         Convex-owned",
    "tests/foundation.test.ts",
    "scripts/                verify-secrets.sh, deploy-check.sh",
  ],
  rules: [
    "Every public function, action and HTTP route carries a `// @praxis:auth <mode>` comment directly above it (user, webhook, operator, or public with a reason).",
    "Public functions validate args and returns, call the auth helper first (requireUser(ctx)), and never trust a user id from args.",
    "Derived rows are written by the same mutation; actions change state only through internal mutations.",
    "Every table has an index for every query path; no unindexed .filter scans.",
  ],
  checkedRules: [0, 1, 3],
};

const SUPABASE: StackDescriptor = {
  kind: "supabase",
  architecture: "serverless",
  name: "Supabase",
  language: "typescript",
  layers: [
    {
      id: "shared",
      description: "Code every Edge Function may import: typed config, HTTP helpers and the error envelope, auth verifiers, the two clients, logging, the rate limiter and idempotency. Nothing here imports a function.",
      paths: ["supabase/functions/_shared/**"],
      mayImport: [],
      generators: [],
      belongs: ["config.ts, http.ts, auth.ts, clients.ts, observability.ts, rate_limit.ts, idempotency.ts."],
      avoid: ["Function-specific logic.", "Imports from a function folder."],
    },
    {
      id: "functions",
      description: "Edge Functions (Deno), one folder each: index.ts (transport and wiring), handler.ts (logic with injected dependencies), handler_test.ts and deno.json.",
      paths: ["supabase/functions/*/**/*"],
      mayImport: ["shared"],
      generators: ["function"],
      belongs: ["index.ts → handler.ts, handler_test.ts, deno.json."],
      avoid: ["Importing another function's files.", "Reading Deno.env outside _shared/config.ts.", "A second authorization model: the database (RLS) is the authority."],
    },
    {
      id: "migrations",
      description: "Forward-only, timestamped SQL migrations: the data contract. Every table enables RLS in the migration that creates it.",
      paths: ["supabase/migrations/**"],
      mayImport: [],
      generators: ["resource", "rpc", "job", "migration"],
      belongs: ["Tables, constraints, indexes, RLS policies, grants, RPCs, triggers, buckets."],
      avoid: ["Editing a migration that may have been applied: add a new one."],
    },
    {
      id: "tests",
      description: "pgTAP suites: RLS on every table, grants, the rate limiter, idempotency, and one suite per feature.",
      paths: ["supabase/tests/**"],
      mayImport: ["*"],
      generators: [],
      belongs: ["00_foundation_test.sql and NN_<feature>_test.sql, each inside begin; … rollback;."],
      avoid: ["Tests that commit."],
    },
    {
      id: "config",
      description: "Platform configuration: config.toml (one [functions.<name>] block per function) and the local seed.",
      paths: ["supabase/config.toml", "supabase/seed.sql"],
      mayImport: [],
      generators: [],
      belongs: ["config.toml and seed.sql."],
      avoid: ["Secrets: config.toml reads them through env(...)."],
    },
    {
      id: "types",
      description: "Database types generated by supabase gen types, committed; CI fails when stale.",
      paths: ["types/**"],
      mayImport: [],
      generators: [],
      belongs: ["database.ts (generated)."],
      avoid: ["Hand edits."],
    },
    {
      id: "tooling",
      description: "Operational scripts: the secret preflight and the deploy check.",
      paths: ["scripts/**"],
      mayImport: ["*"],
      generators: [],
      belongs: ["verify-secrets.sh, deploy-check.sh."],
      avoid: ["Scripts that print secret values."],
    },
  ],
  moduleRules: {
    layer: "functions",
    root: "supabase/functions",
    exclude: ["_shared"],
    publicEntry: "index.ts",
    publicFiles: [],
    internal: ["handler.ts"],
    flow: [["index.ts"], ["handler.ts"]],
    dataAccess: null,
    tests: ["**/*_test.ts"],
  },
  contracts: {
    migrations: "supabase/migrations",
    types: "types/database.ts",
    config: "supabase/config.toml",
    policyTests: "supabase/tests",
  },
  anchors: {
    "supabase/config.toml": ["functions"],
  },
  envAccess: ["supabase/functions/_shared/config.ts"],
  tests: ["**/*_test.ts", "supabase/tests/**"],
  sources: {
    include: ["supabase/functions/**/*.ts", "supabase/migrations/**/*.sql", "supabase/tests/**/*.sql"],
    exclude: [],
  },
  folderNotes: [
    { path: "supabase/migrations/README.md", layer: "migrations" },
    { path: "supabase/functions/README.md", layer: "functions" },
    { path: "supabase/functions/_shared/README.md", layer: "shared" },
  ],
  enforcement: {
    tool: "praxiflow doctor --architecture, supabase db lint and pgTAP",
    packages: {},
    config: "supabase/config.toml",
    command: (pm) => run(pm, "lint"),
  },
  commands: (pm) => ({
    dev: run(pm, "dev"),
    test: run(pm, "test"),
    lint: run(pm, "lint"),
    types: run(pm, "types"),
    "deploy:check": run(pm, "deploy:check"),
    deploy: run(pm, "deploy"),
  }),
  generators: {
    resource: {
      usage: 'resource <name> [--fields "title:text,price:numeric"]',
      writes: "a migration (table, constraints, indexes, RLS on, owner policies with (select auth.uid()), grants, updated_at trigger), a pgTAP suite (owner can CRUD, stranger and anon cannot), regenerated types and the record's features",
    },
    function: {
      usage: "function <name> --auth user|webhook|hook|public|operator",
      writes: "index.ts, handler.ts, handler_test.ts, deno.json, the config.toml block with the matching verify_jwt and a comment, and its env names in .env.example",
    },
    rpc: {
      usage: "rpc <name> --role authenticated|service_role",
      writes: "a migration with a security definer function, a fixed search_path, the revoke/grant pair and a pgTAP privilege test",
    },
    job: {
      usage: 'job <name> --schedule "0 3 * * *"',
      writes: "a pg_cron schedule that calls an RPC or a function",
      requiresAnyCapability: ["scheduled-jobs"],
    },
    migration: {
      usage: "migration <name>",
      writes: "an empty migration with the header (what, why, reversible and how)",
    },
  },
  tree: [
    "supabase/",
    "├── config.toml         project config + one [functions.<name>] block per function",
    "├── migrations/         forward-only SQL (the data contract), RLS in every table's migration",
    "├── seed.sql            local/dev seed",
    "├── functions/",
    "│   ├── _shared/        config, http, auth, clients, observability, rate_limit, idempotency",
    "│   └── <name>/         index.ts → handler.ts, handler_test.ts, deno.json",
    "└── tests/              pgTAP: 00_foundation_test.sql, NN_<feature>_test.sql",
    "types/database.ts       generated types (committed)",
    "scripts/                verify-secrets.sh, deploy-check.sh",
  ],
  rules: [
    "The database mutation is authoritative: derived rows are written by triggers or RPCs in the same transaction.",
    "Every table enables row level security in the migration that creates it; policies wrap auth.uid() as (select auth.uid()).",
    "A function with verify_jwt = false calls a verifier from _shared/auth.ts or carries a `// @praxis:public <reason>` marker.",
    "Never reference the service-role key in frontend code.",
    "Deploy order is fixed: secrets → migrations (supabase db push) → functions.",
  ],
  checkedRules: [1, 2, 3],
};

export const STACK_DESCRIPTORS: Readonly<Record<BackendKind, StackDescriptor>> = {
  express: EXPRESS,
  django: DJANGO,
  gin: GIN,
  convex: CONVEX,
  supabase: SUPABASE,
};

export function stackDescriptor(kind: BackendKind): StackDescriptor {
  const descriptor = STACK_DESCRIPTORS[kind];
  if (!descriptor) throw new Error(`Unknown stack or platform "${kind}".`);
  return descriptor;
}

export function isServerStack(value: string): value is ServerStack {
  return value === "express" || value === "django" || value === "gin";
}

export function isServerlessPlatform(value: string): value is ServerlessPlatform {
  return value === "convex" || value === "supabase";
}

/**
 * The layout statement serverless ARCHITECTURE.md opens with (spec 6): the
 * conventions match the server stacks, the folders do not.
 */
export const SERVERLESS_LAYOUT_STATEMENT =
  "The platform dictates this layout. Praxis keeps the same conventions as its server stacks (contracts, typed config, tests, environments, CI, agent files and enforcement) but not the same folders, because the platform decides where functions, schema and migrations live.";
