import type { Capability } from "../config/capabilities";
import type { PraxisConfig } from "../config/schema";
import { isFullstackView } from "../config/legacy";
import type { ServerStack } from "../config/v4";
import { selectionContext } from "./manifest";

/*
 * The language-neutral infrastructure templates (spec 7.4): infra.compose,
 * infra.kubernetes and infra.terraform.* hold one template per artefact, and
 * everything that differs between the server stacks is in the table below.
 * The composer turns it into {{compose...}} and {{kubernetes...}} tokens
 * (infrastructureTokens), which the templates and their capability patches
 * use. A new stack is a new row; a capability that needs a stack's command
 * (a worker, a seed job) reads it from the row, and a row without it stops
 * generation with a message naming the missing parameter.
 *
 * The Django and Gin rows reproduce, byte for byte, what their 1.x templates
 * (pro.compose, pro.kubernetes) wrote, so their projects did not change when
 * the templates were merged.
 */

/** The health probes every server stack serves (spec 5.5); Compose and Kubernetes use them as is. */
export const HEALTH_PATHS = {
  live: "/api/v1/health/live",
  ready: "/api/v1/health/ready",
  startup: "/api/v1/health/startup",
} as const;

/** The image name the manifests use for the API; Kustomize maps it to the registry. */
export const API_IMAGE = "praxis-api";

/** A value of the praxis-secrets Secret, as an environment variable. */
export interface SecretValue {
  name: string;
  key: string;
}

/** How a process starts in the API image: Compose `entrypoint` or `command`. */
export interface ProcessStart {
  entrypoint?: readonly string[];
  command?: readonly string[];
  /**
   * The Compose health check of a long-running process (worker, scheduler).
   * Without one the service keeps whatever the image declares.
   */
  healthcheck?: readonly string[];
}

export interface Resources {
  requests: string;
  limits: string;
}

/** How the database migrations run before the API starts. */
export type MigrationRunner =
  /**
   * A one-shot run of the API image: the Compose migrate service (built like the API, which
   * waits for it) and an init container of the API Deployment (Kubernetes).
   */
  | { kind: "api-command"; kubernetesCommand: readonly string[] }
  /** The golang-migrate image reading the SQL files (Compose bind mount, Kubernetes ConfigMap). */
  | { kind: "migrate-tool"; image: string; composeCommand: readonly string[]; kubernetesArgs: readonly string[] }
  /** A separate image built from the Dockerfile's migrate target. */
  | { kind: "migrate-image"; image: string; command: readonly string[]; composeEnvironment: readonly string[] }
  /**
   * A command of the API image (Gin's /migrate, which embeds db/migrations): a
   * one-shot Compose service built like the API, and an init container of the API image.
   */
  | { kind: "api-binary"; entrypoint: readonly string[]; composeEnvironment: readonly string[] };

export interface StackInfrastructure {
  /** The port the API listens on inside its container. */
  port: number;
  /** The numeric user the API image runs as, and the comment that says why. */
  user: { id: number; note: string };
  migrations: MigrationRunner;
  compose: {
    /** The comment lines at the top of docker-compose.yml. */
    header: (projectType: PraxisConfig["projectType"]) => readonly string[];
    /**
     * Whether the file names the Compose project (`name: <project>`), which then
     * must be a valid Compose project name. Express leaves it to the folder name,
     * so its project names keep the npm rules (dots allowed).
     */
    projectName: boolean;
    /** The API's environment, as `KEY: value` lines. */
    apiEnvironment: readonly string[];
    /** Set when the published port can be overridden (`${API_PORT:-4000}`). */
    portVariable?: string;
    /** Set when the API reads a .env file beside the Compose file. */
    envFile?: true;
    /** Set when the API's start command must be given (Django migrates, then starts). */
    apiCommand?: readonly string[];
    healthcheck: readonly string[];
    healthcheckStartPeriod: string;
    /** What a container that uses the database needs in its environment. */
    databaseEnvironment: readonly string[];
  };
  kubernetes: {
    /** The API's configuration (app-config), as `KEY: value` lines; LOG_LEVEL is placed after them. */
    config: readonly string[];
    logLevel: string;
    /** Configuration lines after LOG_LEVEL. */
    configAfterLogLevel: readonly string[];
    /** The praxis-secrets values a container that uses the database needs. */
    databaseSecrets: readonly SecretValue[];
    /** A comment above the probes, and the headers they send. */
    probes: { note?: string; headers?: string };
    /**
     * How long the API container's preStop hook waits: the kubelet runs it before SIGTERM,
     * while the pod is removed from the Service's endpoints, so no new request reaches a
     * process that is draining. It is Kubernetes' own sleep action (GA in 1.34, on by
     * default since 1.30), not an exec of `sleep`, because the Express and Gin images are
     * distroless and have no shell or sleep binary. The wait plus SHUTDOWN_DRAIN_TIMEOUT_MS
     * and the adapters' stops fit in the Deployment's terminationGracePeriodSeconds (45).
     */
    preStopSleepSeconds: number;
    resources: { api: Resources; migrate: Resources };
    /** What k8s/README.md says about the praxis-secrets keys. */
    secretsNote: readonly string[];
  };
  /** Background processes, when the stack implements the capability that runs them. */
  jobs?: {
    /** Whether the worker and the scheduler get the database environment. */
    useDatabase: boolean;
    /** Whether the job containers read app-config and need a writable /tmp. */
    appConfig: boolean;
    /**
     * Whether the worker and the scheduler read the .env file beside the Compose
     * file, as the API does (they load the same configuration).
     */
    envFile?: true;
    /**
     * Whether the worker and the scheduler get every secret the API gets in
     * Kubernetes (they validate the same configuration), not only the database's.
     */
    apiSecrets?: true;
    /**
     * The worker's and the scheduler's Compose environment, before REDIS_URL;
     * the database environment when omitted (and useDatabase is set).
     */
    environment?: readonly string[];
    worker?: ProcessStart & { resources: Resources };
    scheduler?: ProcessStart & { resources: Resources };
    seed?: ProcessStart & { resources: Resources; secrets: readonly string[] };
  };
}

const DJANGO_SECRETS: readonly SecretValue[] = [
  { name: "DJANGO_SECRET_KEY", key: "django-secret-key" },
  { name: "DATABASE_URL", key: "database-url" },
];
const DATABASE_URL_SECRET: readonly SecretValue[] = [{ name: "DATABASE_URL", key: "database-url" }];

const LOCAL_ONLY_HEADER = [
  "# Local development only: the credentials below (app/app) are fixed and ports are published",
  "# on 127.0.0.1 only. Never deploy this file; production secrets come from your secret manager.",
];

export const STACK_INFRASTRUCTURE: Readonly<Record<ServerStack, StackInfrastructure>> = {
  express: {
    port: 4000,
    user: {
      id: 65532,
      note: "The image's non-root user (distroless \"nonroot\"); the migrate image would otherwise run as uid 1000.",
    },
    migrations: {
      kind: "migrate-image",
      image: "praxis-migrate",
      command: ["prisma", "migrate", "deploy"],
      composeEnvironment: ["DATABASE_URL: postgresql://app:app@postgres:5432/app"],
    },
    compose: {
      header: (projectType) => [
        "# The local stack for {{projectName}}: PostgreSQL, a one-shot migrate job, the API and",
        "# every service the selected capabilities need.",
        "#",
        "#   docker compose up --build --wait     build, migrate once, start; returns when healthy",
        "#   docker compose run --rm migrate      apply new migrations later",
        "#   docker compose down                  stop (add --volumes to drop the database)",
        "#",
        ...(projectType === "fullstack"
          ? [
              "# The images build from the repository root, where the workspace's lockfile and",
              "# install policy live. The API runs the production image (NODE_ENV=production), so it",
              "# applies the same guards as a deployment: put a real value for every required secret",
              "# in backend/.env first. Migrations run in their own container before the API starts,",
              "# never at API start. Published ports bind to 127.0.0.1, so only this machine can",
              "# reach them. The PostgreSQL credentials are local-development defaults: never reuse",
              "# them elsewhere.",
            ]
          : [
              "# The API runs the production image (NODE_ENV=production), so it applies the same",
              "# guards as a deployment: put a real value for every required secret in .env first.",
              "# Migrations run in their own container before the API starts, never at API start.",
              "# Published ports bind to 127.0.0.1, so only this machine can reach them. The",
              "# PostgreSQL credentials are local-development defaults: never reuse them elsewhere.",
            ]),
      ],
      projectName: false,
      apiEnvironment: ["NODE_ENV: production", "PORT: \"4000\"", "DATABASE_URL: postgresql://app:app@postgres:5432/app"],
      portVariable: "API_PORT",
      envFile: true,
      healthcheck: ["CMD", "/nodejs/bin/node", "dist/server.js", "healthcheck"],
      healthcheckStartPeriod: "20s",
      databaseEnvironment: ["DATABASE_URL: postgresql://app:app@postgres:5432/app"],
    },
    kubernetes: {
      config: ["NODE_ENV: production", "PORT: \"4000\""],
      logLevel: "info",
      configAfterLogLevel: ["TRUSTED_PROXIES: 10.0.0.0/8"],
      databaseSecrets: DATABASE_URL_SECRET,
      probes: {},
      // SIGTERM marks the API not ready and closes the listener (src/server.ts); the pause before it
      // gives the endpoints time to drop the pod, so no new request reaches a closed listener.
      preStopSleepSeconds: 5,
      resources: {
        api: { requests: "{ cpu: 100m, memory: 256Mi }", limits: "{ cpu: \"1\", memory: 512Mi }" },
        migrate: { requests: "{ cpu: 100m, memory: 256Mi }", limits: "{ cpu: 500m, memory: 512Mi }" },
      },
      // Filled in per project from the API's secrets (expressSecrets), which depend on the auth provider.
      secretsNote: [],
    },
    // The worker, the scheduler and the seed run from the API image: distroless Node.js,
    // whose entrypoint is node, so Compose and Kubernetes both give the whole command.
    jobs: {
      useDatabase: true,
      appConfig: true,
      envFile: true,
      apiSecrets: true,
      // As the API: the production image's guards, whatever NODE_ENV the .env file holds.
      environment: ["NODE_ENV: production", "DATABASE_URL: postgresql://app:app@postgres:5432/app"],
      worker: {
        entrypoint: ["/nodejs/bin/node", "dist/jobs/worker.js"],
        healthcheck: ["CMD", "/nodejs/bin/node", "dist/jobs/worker.js", "healthcheck"],
        resources: { requests: "{ cpu: 100m, memory: 256Mi }", limits: "{ cpu: \"1\", memory: 512Mi }" },
      },
      scheduler: {
        entrypoint: ["/nodejs/bin/node", "dist/jobs/scheduler.js"],
        healthcheck: ["CMD", "/nodejs/bin/node", "dist/jobs/scheduler.js", "healthcheck"],
        resources: { requests: "{ cpu: 50m, memory: 128Mi }", limits: "{ cpu: 500m, memory: 256Mi }" },
      },
      seed: {
        // prisma/seed.ts, compiled by the build into dist/seed (tsconfig.seed.json).
        entrypoint: ["/nodejs/bin/node", "dist/seed/prisma/seed.js"],
        // With JWT auth the seed also creates an admin account (expressSeedSecrets).
        secrets: ["SEED_METADATA_VALUE"],
        resources: { requests: "{ cpu: 50m, memory: 128Mi }", limits: "{ cpu: 500m, memory: 256Mi }" },
      },
    },
  },
  django: {
    port: 8000,
    user: { id: 10001, note: "The image's numeric \"app\" user (see Dockerfile), so the kubelet can verify it is not root." },
    // The API image runs the migrations: a one-shot Compose service and a Kubernetes init container.
    migrations: { kind: "api-command", kubernetesCommand: ["python", "manage.py", "migrate", "--noinput"] },
    compose: {
      header: () => [
        ...LOCAL_ONLY_HEADER,
        "#",
        "#   docker compose up --build --wait     build, migrate once, start; returns when healthy",
        "#   docker compose run --rm migrate      apply new migrations later",
        "#   docker compose down                  stop (add --volumes to drop the database)",
      ],
      projectName: true,
      apiEnvironment: [
        "DJANGO_SETTINGS_MODULE: config.settings.development",
        "DJANGO_SECRET_KEY: local-development-only-secret-key",
        "# \"api\" is the in-network host name Prometheus and the blackbox probe use.",
        "ALLOWED_HOSTS: localhost,127.0.0.1,api",
        "DATABASE_URL: postgresql://app:app@postgres:5432/app",
        "PORT: \"8000\"",
      ],
      healthcheck: ["CMD", "python", "-m", "config.healthcheck"],
      healthcheckStartPeriod: "20s",
      databaseEnvironment: [
        "DJANGO_SETTINGS_MODULE: config.settings.development",
        "DJANGO_SECRET_KEY: local-development-only-secret-key",
        "DATABASE_URL: postgresql://app:app@postgres:5432/app",
      ],
    },
    kubernetes: {
      config: [
        "DJANGO_SETTINGS_MODULE: config.settings.production",
        "ALLOWED_HOSTS: api,{{projectName}}",
        "PORT: \"8000\"",
      ],
      logLevel: "INFO",
      configAfterLogLevel: ["TRUSTED_PROXIES: 10.0.0.0/8"],
      databaseSecrets: DJANGO_SECRETS,
      // The probes are answered before ALLOWED_HOSTS is checked (core/http/health.py), so they need no Host header.
      probes: {},
      // gunicorn's workers report not ready on SIGTERM (config/asgi.py); the pause before it gives the
      // endpoints time to drop the pod, so no new request reaches a worker that is draining.
      preStopSleepSeconds: 5,
      resources: {
        api: { requests: "{ cpu: 100m, memory: 256Mi }", limits: "{ cpu: \"1\", memory: 1Gi }" },
        migrate: { requests: "{ cpu: 100m, memory: 256Mi }", limits: "{ cpu: \"1\", memory: 512Mi }" },
      },
      secretsNote: ["The Django API requires `django-secret-key` and `database-url` (a PostgreSQL URL such as", "`postgresql://app:<password>@<host>:5432/app`)."],
    },
    jobs: {
      useDatabase: true,
      appConfig: true,
      // They load the same Django settings as the API, which production refuses without its secrets.
      apiSecrets: true,
      // The image's HEALTHCHECK probes the API's port, which the worker and the scheduler do not
      // serve, so Compose turns it off for them (a Celery ping does not fit the 3 s probe timeout).
      worker: {
        command: ["celery", "-A", "config", "worker", "--loglevel=INFO", "--concurrency=2"],
        healthcheck: ["NONE"],
        resources: { requests: "{ cpu: 100m, memory: 256Mi }", limits: "{ cpu: \"1\", memory: 1Gi }" },
      },
      scheduler: {
        command: ["celery", "-A", "config", "beat", "--loglevel=INFO", "--schedule=/tmp/celerybeat-schedule"],
        healthcheck: ["NONE"],
        resources: { requests: "{ cpu: 50m, memory: 128Mi }", limits: "{ cpu: 500m, memory: 512Mi }" },
      },
      seed: {
        command: ["python", "manage.py", "seed"],
        secrets: ["SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD", "SEED_METADATA_VALUE"],
        resources: { requests: "{ cpu: 100m, memory: 256Mi }", limits: "{ cpu: \"1\", memory: 512Mi }" },
      },
    },
  },
  gin: {
    port: 8080,
    user: {
      id: 65532,
      note: "The image's non-root user (distroless \"nonroot\"), so the kubelet can verify it is not root.",
    },
    // cmd/migrate, built into the API image with db/migrations embedded: a new
    // migration needs no Compose or Kubernetes change.
    migrations: {
      kind: "api-binary",
      entrypoint: ["/migrate"],
      composeEnvironment: ["APP_ENV: development", "DATABASE_URL: postgres://app:app@postgres:5432/app?sslmode=disable"],
    },
    compose: {
      header: () => [
        "# The local stack for {{projectName}}: PostgreSQL, a one-shot migrate job, the API and",
        "# every service the selected capabilities need.",
        "#",
        "#   docker compose up --build --wait     build, migrate once, start; returns when healthy",
        "#   docker compose run --rm migrate      apply new migrations later",
        "#   docker compose down                  stop (add --volumes to drop the database)",
        "#",
        ...LOCAL_ONLY_HEADER,
      ],
      projectName: true,
      apiEnvironment: [
        "APP_ENV: development",
        "DATABASE_URL: postgres://app:app@postgres:5432/app?sslmode=disable",
        "PORT: \"8080\"",
      ],
      // A .env beside the Compose file fills what the environment above leaves out (secrets,
      // provider credentials); the lines above win.
      envFile: true,
      healthcheck: ["CMD", "/api", "healthcheck"],
      healthcheckStartPeriod: "10s",
      databaseEnvironment: ["DATABASE_URL: postgres://app:app@postgres:5432/app?sslmode=disable"],
    },
    kubernetes: {
      config: ["APP_ENV: production", "PORT: \"8080\""],
      logLevel: "info",
      configAfterLogLevel: ["TRUSTED_PROXIES: 10.0.0.0/8"],
      databaseSecrets: DATABASE_URL_SECRET,
      probes: {},
      // SIGTERM marks the API not ready and runs http.Server.Shutdown (cmd/api/main.go); the pause
      // before it gives the endpoints time to drop the pod, so no new request reaches a closed listener.
      preStopSleepSeconds: 5,
      resources: {
        api: { requests: "{ cpu: 100m, memory: 128Mi }", limits: "{ cpu: \"1\", memory: 512Mi }" },
        migrate: { requests: "{ cpu: 50m, memory: 64Mi }", limits: "{ cpu: 500m, memory: 256Mi }" },
      },
      // Filled in per project from the API's secrets (ginSecrets).
      secretsNote: [],
    },
    // The worker, the scheduler and the seed are commands of the API image (cmd/...)
    // and load the same configuration as the API.
    jobs: {
      useDatabase: true,
      appConfig: true,
      apiSecrets: true,
      envFile: true,
      environment: ["APP_ENV: development", "DATABASE_URL: postgres://app:app@postgres:5432/app?sslmode=disable"],
      worker: {
        entrypoint: ["/worker"],
        healthcheck: ["CMD", "/worker", "healthcheck"],
        resources: { requests: "{ cpu: 100m, memory: 128Mi }", limits: "{ cpu: \"1\", memory: 512Mi }" },
      },
      scheduler: {
        entrypoint: ["/scheduler"],
        healthcheck: ["CMD", "/scheduler", "healthcheck"],
        resources: { requests: "{ cpu: 50m, memory: 64Mi }", limits: "{ cpu: 500m, memory: 256Mi }" },
      },
      seed: {
        entrypoint: ["/seed"],
        secrets: ["SEED_METADATA_VALUE"],
        resources: { requests: "{ cpu: 50m, memory: 64Mi }", limits: "{ cpu: 500m, memory: 256Mi }" },
      },
    },
  },
};

/**
 * What the Express worker and scheduler need in Compose besides the database
 * and Redis: they load the same configuration as the API, which refuses to
 * start in production without each chosen capability's settings. These are the
 * lines infra.compose's patches give the API (its S3 secret as on Express).
 */
const EXPRESS_JOB_CAPABILITY_ENVIRONMENT: Partial<Record<Capability, (name: string) => readonly string[]>> = {
  "object-storage": () => [
    "S3_ENDPOINT: http://object-storage:7070",
    "S3_REGION: us-east-1",
    "S3_BUCKET: praxis",
    "S3_ACCESS_KEY: praxis",
    "S3_SECRET_KEY: local-development-only-object-storage-secret",
  ],
  search: () => ["ELASTICSEARCH_URL: http://elasticsearch:9200"],
  kafka: (name) => ["KAFKA_BROKERS: redpanda:9092", "KAFKA_TOPIC: application-events", `KAFKA_GROUP_ID: ${name}`],
  opentelemetry: (name) => ["OTEL_EXPORTER_OTLP_ENDPOINT: http://otel-collector:4318", `OTEL_SERVICE_NAME: ${name}`],
};

/** The capability lines of the Express worker's and scheduler's Compose environment, in catalog order. */
function expressJobCapabilityEnvironment(config: PraxisConfig): string[] {
  const resolved = selectionContext(config).capabilities;
  return resolved.flatMap((capability) => EXPRESS_JOB_CAPABILITY_ENVIRONMENT[capability]?.(config.name) ?? []);
}

/** The server stack of an engine view, or undefined for frontend-only and serverless projects. */
export function serverStackOf(config: PraxisConfig): ServerStack | undefined {
  if (config.projectType === "pro-backend") return config.pro.stack === "python-django" ? "django" : "gin";
  return config.backend ? "express" : undefined;
}

/** The Express API's praxis-secrets values: the database, then its auth provider's keys. */
function expressSecrets(config: PraxisConfig): SecretValue[] {
  const auth = config.projectType === "pro-backend" ? "none" : config.backend?.auth;
  const names = auth === "self-hosted"
    ? ["JWT_SIGNING_KEY"]
    : auth === "clerk"
      ? ["CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"]
      : auth === "supabase"
        ? ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]
        : [];
  // Social sign-in signs its state cookie with SESSION_SECRET; the provider
  // credentials are optional keys (infra.kubernetes), one pair per provider used.
  const social = config.projectType !== "pro-backend" && config.backend?.server?.auth?.social ? ["SESSION_SECRET"] : [];
  return [...DATABASE_URL_SECRET, ...[...names, ...social].map((name) => ({ name, key: secretKey(name) }))];
}

/**
 * The Django praxis-secrets values: the settings the API, the migrations, the
 * worker, the scheduler and the seed all load, so each needs the signing key
 * JWT auth reads (production refuses to start without it).
 */
function djangoSecrets(config: PraxisConfig): SecretValue[] {
  const jwt = selectionContext(config).capabilities.includes("jwt-auth");
  return [...DJANGO_SECRETS, ...(jwt ? [{ name: "JWT_SIGNING_KEY", key: secretKey("JWT_SIGNING_KEY") }] : [])];
}

/**
 * The Gin API's praxis-secrets values: the database, then the signing keys its
 * capabilities read (internal/config refuses them under 32 characters in production).
 */
function ginSecrets(config: PraxisConfig): SecretValue[] {
  const resolved = selectionContext(config).capabilities;
  const names = [
    ...(resolved.includes("jwt-auth") ? ["JWT_SIGNING_KEY"] : []),
    ...(resolved.includes("social-auth") ? ["SESSION_SECRET"] : []),
  ];
  return [...DATABASE_URL_SECRET, ...names.map((name) => ({ name, key: secretKey(name) }))];
}

/** The variables the seed reads besides the database: the admin account too when the API has JWT auth. */
function seedSecrets(config: PraxisConfig, stack: ServerStack, listed: readonly string[]): readonly string[] {
  if (stack !== "express") return listed;
  const jwt = config.projectType !== "pro-backend" && config.backend?.auth === "self-hosted";
  return jwt ? ["SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD", ...listed] : listed;
}

/** SEED_ADMIN_EMAIL -> seed-admin-email: the praxis-secrets key of a variable. */
function secretKey(name: string): string {
  return name.toLowerCase().replace(/_/g, "-");
}

const list = (values: readonly string[]) => `[${values.map((value) => JSON.stringify(value)).join(", ")}]`;
const lines = (indent: number, values: readonly string[]) => values.map((value) => `${" ".repeat(indent)}${value}\n`).join("");

/** `- name: X` with valueFrom.secretKeyRef, in the long form the API Deployment uses. */
function longSecrets(secrets: readonly SecretValue[]): string {
  return secrets.map(({ name, key }) => [
    `            - name: ${name}`,
    "              valueFrom:",
    "                secretKeyRef:",
    "                  name: praxis-secrets",
    `                  key: ${key}`,
  ].map((line) => `${line}\n`).join("")).join("");
}

/** The same in the one-line form the worker, scheduler and seed manifests use. */
function compactSecrets(secrets: readonly SecretValue[]): string {
  return secrets.map(({ name, key }) =>
    `            - name: ${name}\n              valueFrom: { secretKeyRef: { name: praxis-secrets, key: ${key} } }\n`).join("");
}

type TokenSource = Record<string, () => string>;

/**
 * The infrastructure tokens of a server project. Each is computed when a
 * template uses it, so a stack without a parameter fails only when a
 * template needs it, naming what is missing.
 */
export function infrastructureTokens(config: PraxisConfig): TokenSource {
  const stack = serverStackOf(config);
  if (!stack) return {};
  const row = STACK_INFRASTRUCTURE[stack];
  const fullstack = isFullstackView(config);
  const jobs = () => {
    if (!row.jobs) throw missing(stack, "background processes (worker, scheduler, seed)");
    return row.jobs;
  };
  const job = (name: "worker" | "scheduler" | "seed") => {
    const value = jobs()[name];
    if (!value) throw missing(stack, `the ${name} command`);
    return value;
  };
  const start = (process: ProcessStart) => ({
    entrypoint: process.entrypoint ? `    entrypoint: ${list(process.entrypoint)}\n` : "",
    command: process.command ? `    command: ${list(process.command)}\n` : "",
  });
  const healthcheck = (process: ProcessStart) => (process.healthcheck
    ? `    healthcheck:\n      test: ${list(process.healthcheck)}\n      interval: 10s\n      timeout: 3s\n      retries: 5\n      start_period: 20s\n`
    : "");
  const secrets = () => (stack === "express" ? expressSecrets(config) : stack === "gin" ? ginSecrets(config) : djangoSecrets(config));
  // Every server stack now runs its migrations in a one-shot migrate service the API waits for.
  const databaseReady = () => "      migrate:\n        condition: service_completed_successfully\n";
  // Express builds from the workspace root, where the lockfile and install policy
  // live; a Django or Gin backend beside a frontend builds from backend/ alone.
  const composeBuild = () => (fullstack && stack !== "express"
    ? "      context: ./backend\n"
    : `      context: .\n${fullstack ? "      dockerfile: backend/Dockerfile\n" : ""}`);
  const migrations = row.migrations;

  return {
    backendPort: () => String(row.port),
    healthLivePath: () => HEALTH_PATHS.live,
    healthReadyPath: () => HEALTH_PATHS.ready,
    healthStartupPath: () => HEALTH_PATHS.startup,

    // Compose: docker-compose.yml
    composeHeader: () => lines(0, row.compose.header(fullstack ? "fullstack" : config.projectType)),
    // Where the capabilities' ops/ files (nginx, Prometheus, collectors, load tests) sit,
    // from docker-compose.yml: beside it, or in backend/ beside a frontend on Django and Gin.
    composeOpsDirectory: () => (fullstack && stack !== "express" ? "./backend/ops" : "./ops"),
    composeProjectName: () => (row.compose.projectName ? "name: {{projectName}}\n" : ""),
    composeBuild,
    composeMigrateService: () => {
      if (migrations.kind === "api-command") {
        return [
          "  migrate:\n",
          `    build:\n${composeBuild()}`,
          `    command: ${list(migrations.kubernetesCommand)}\n`,
          `    environment:\n${lines(6, row.compose.databaseEnvironment)}`,
          "    depends_on:\n      postgres:\n        condition: service_healthy\n",
          "    restart: \"no\"\n",
        ].join("");
      }
      const head = migrations.kind === "api-binary"
        ? `  migrate:\n    build:\n${composeBuild()}    entrypoint: ${list(migrations.entrypoint)}\n    environment:\n${lines(6, migrations.composeEnvironment)}`
        : migrations.kind === "migrate-tool"
        ? [
            "  migrate:\n",
            `    image: ${migrations.image}\n`,
            "    volumes:\n",
            "      - ./db/migrations:/migrations:ro\n",
            `    command: ${list(migrations.composeCommand)}\n`,
          ].join("")
        : `  migrate:\n    build:\n${composeBuild()}      target: migrate\n    environment:\n${lines(6, migrations.composeEnvironment)}`;
      return `${head}    depends_on:\n      postgres:\n        condition: service_healthy\n    restart: "no"\n`;
    },
    composeApiEnvFile: () => (row.compose.envFile
      ? `    env_file:\n      - path: ./${fullstack ? "backend/" : ""}.env\n        required: false\n`
      : ""),
    composeApiEnvironment: () => lines(6, row.compose.apiEnvironment),
    // Next.js with Clerk has a server-only secret: the frontend service reads its .env, as the API reads its own.
    composeFrontendEnvFile: () => (fullstack && config.projectType !== "pro-backend" && config.backend?.auth === "clerk" && config.frontend?.framework === "next"
      ? "    # proxy.ts reads the Clerk secret key when the server runs: set it in frontend/.env.\n"
        + "    env_file:\n      - path: ./frontend/.env\n        required: false\n"
      : ""),
    composeApiPorts: () => (row.compose.portVariable
      ? `      # Set ${row.compose.portVariable} if ${row.port} is taken.\n      - "127.0.0.1:\${${row.compose.portVariable}:-${row.port}}:${row.port}"\n`
      : `      - "127.0.0.1:${row.port}:${row.port}"\n`),
    composeDatabaseReady: databaseReady,
    composeApiCommand: () => (row.compose.apiCommand ? `    command: ${list(row.compose.apiCommand)}\n` : ""),
    composeHealthcheck: () => list(row.compose.healthcheck),
    composeHealthcheckStartPeriod: () => row.compose.healthcheckStartPeriod,
    // Compose: the worker, scheduler and seed services (background-jobs, scheduled-jobs, seed-data)
    composeJobEnvironment: () => lines(6, [
      ...(jobs().environment ?? (jobs().useDatabase ? row.compose.databaseEnvironment : [])),
      ...(stack === "express" ? expressJobCapabilityEnvironment(config) : []),
    ]),
    composeJobDatabaseReady: () => (jobs().useDatabase ? databaseReady() : ""),
    composeJobEnvFile: () => (jobs().envFile ? `    env_file:\n      - path: ./${fullstack ? "backend/" : ""}.env\n        required: false\n` : ""),
    composeWorkerEntrypoint: () => start(job("worker")).entrypoint,
    composeWorkerCommand: () => start(job("worker")).command,
    composeWorkerHealthcheck: () => healthcheck(job("worker")),
    composeSchedulerEntrypoint: () => start(job("scheduler")).entrypoint,
    composeSchedulerCommand: () => start(job("scheduler")).command,
    composeSchedulerHealthcheck: () => healthcheck(job("scheduler")),
    composeSeedEntrypoint: () => start(job("seed")).entrypoint,
    composeSeedCommand: () => start(job("seed")).command,
    composeSeedEnvironment: () => lines(6, [
      ...row.compose.databaseEnvironment,
      ...seedSecrets(config, stack, (job("seed") as { secrets: readonly string[] }).secrets).map((name) => `${name}: \${${name}:-}`),
    ]),

    // Kubernetes: k8s/base and k8s/tools
    kubernetesUser: () => String(row.user.id),
    kubernetesUserNote: () => `        # ${row.user.note}\n`,
    kubernetesMigrateContainer: () => {
      const secretsBlock = `          env:\n${longSecrets(migrations.kind === "api-command" ? secrets() : DATABASE_URL_SECRET)}`;
      if (migrations.kind === "api-command") {
        return `          image: ${API_IMAGE}\n          command: ${list(migrations.kubernetesCommand)}\n`
          + "          envFrom:\n            - configMapRef:\n                name: app-config\n"
          + secretsBlock;
      }
      if (migrations.kind === "migrate-tool") {
        return `          image: ${migrations.image}\n          args: ${list(migrations.kubernetesArgs)}\n${secretsBlock}`;
      }
      if (migrations.kind === "api-binary") {
        return `          image: ${API_IMAGE}\n          command: ${list(migrations.entrypoint)}\n`
          + "          envFrom:\n            - configMapRef:\n                name: app-config\n"
          + secretsBlock;
      }
      return `          image: ${migrations.image}\n          command: ${list(migrations.command)}\n${secretsBlock}`;
    },
    kubernetesMigrateVolumeMounts: () => (migrations.kind === "migrate-tool"
      ? "          volumeMounts:\n            - name: migrations\n              mountPath: /migrations\n              readOnly: true\n"
      : ""),
    kubernetesMigrateVolumes: () => (migrations.kind === "migrate-tool"
      ? "        - name: migrations\n          configMap:\n            name: database-migrations\n"
      : ""),
    kubernetesMigrateRequests: () => row.kubernetes.resources.migrate.requests,
    kubernetesMigrateLimits: () => row.kubernetes.resources.migrate.limits,
    kubernetesApiSecrets: () => longSecrets(secrets()),
    kubernetesApiRequests: () => row.kubernetes.resources.api.requests,
    kubernetesApiLimits: () => row.kubernetes.resources.api.limits,
    kubernetesProbeNote: () => (row.kubernetes.probes.note ? `          # ${row.kubernetes.probes.note}\n` : ""),
    kubernetesProbeHeaders: () => (row.kubernetes.probes.headers ? `, ${row.kubernetes.probes.headers}` : ""),
    kubernetesApiLifecycle: () => "          # The kubelet runs preStop before SIGTERM while the pod leaves the Service's endpoints;\n"
      + "          # SIGTERM then turns readiness to 503, stops accepting and drains the requests in flight.\n"
      + "          # The sleep action needs no shell or sleep binary in the image.\n"
      + `          lifecycle:\n            preStop:\n              sleep:\n                seconds: ${row.kubernetes.preStopSleepSeconds}\n`,
    kubernetesConfig: () => lines(2, row.kubernetes.config),
    kubernetesLogLevel: () => row.kubernetes.logLevel,
    kubernetesConfigAfterLogLevel: () => row.kubernetes.configAfterLogLevel.map((line) => `\n  ${line}`).join(""),
    kubernetesImages: () => (migrations.kind === "migrate-image"
      ? `  - name: ${migrations.image}\n    newName: ghcr.io/your-org/{{projectName}}-migrate\n    newTag: latest\n`
      : ""),
    kubernetesSecretsNote: () => {
      if (row.kubernetes.secretsNote.length > 0) {
        const jwt = secrets().some(({ key }) => key === "jwt-signing-key");
        return [...row.kubernetes.secretsNote, ...(jwt ? ["JWT authentication also needs `jwt-signing-key` (32 or more random characters)."] : [])].join("\n");
      }
      const keys = secrets().map(({ key }) => `\`${key}\``);
      const named = keys.length === 1 ? keys[0] : `${keys.slice(0, -1).join(", ")} and ${keys[keys.length - 1]}`;
      return `The ${stack === "express" ? "Express" : stack === "gin" ? "Gin" : stack} API requires ${named}.`;
    },
    kubernetesJobEnvFrom: () => (jobs().appConfig ? "          envFrom: [{ configMapRef: { name: app-config } }]\n" : ""),
    kubernetesJobSecrets: () => (jobs().apiSecrets
      ? compactSecrets(secrets())
      : jobs().useDatabase ? compactSecrets(row.kubernetes.databaseSecrets) : ""),
    kubernetesJobTmpVolume: () => (jobs().appConfig
      ? "\n          volumeMounts: [{ name: tmp, mountPath: /tmp }]\n      volumes: [{ name: tmp, emptyDir: {} }]"
      : ""),
    kubernetesWorkerCommand: () => list(job("worker").entrypoint ?? job("worker").command ?? []),
    kubernetesWorkerRequests: () => job("worker").resources.requests,
    kubernetesWorkerLimits: () => job("worker").resources.limits,
    kubernetesSchedulerCommand: () => list(job("scheduler").entrypoint ?? job("scheduler").command ?? []),
    kubernetesSchedulerRequests: () => job("scheduler").resources.requests,
    kubernetesSchedulerLimits: () => job("scheduler").resources.limits,
    kubernetesSeedCommand: () => list(job("seed").entrypoint ?? job("seed").command ?? []),
    kubernetesSeedSecrets: () => compactSecrets([
      // The Django seed runs under the production settings, as the API does.
      ...(stack === "django" ? secrets() : row.kubernetes.databaseSecrets),
      ...seedSecrets(config, stack, (job("seed") as { secrets: readonly string[] }).secrets).map((name) => ({ name, key: secretKey(name) })),
    ]),
    kubernetesSeedRequests: () => job("seed").resources.requests,
    kubernetesSeedLimits: () => job("seed").resources.limits,
  };
}

function missing(stack: ServerStack, what: string): Error {
  return new Error(
    `The ${stack} row of the infrastructure parameters (cli/src/composer/infrastructure.ts) has no ${what}, which a selected template needs; this is a bug in Praxis.`,
  );
}
