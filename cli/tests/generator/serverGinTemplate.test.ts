import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ProCapability, proCapabilities, resolveProCapabilities } from "../../src/config/pro";
import { generateProject } from "../../src/generator/generate";

// server.gin on the backend layout contract (spec 5.3): one composition root,
// typed config, platform adapters, internal/http and internal/modules/<feature>.
// Every capability adds to that layout; none writes the 1.x folders.

const roots: string[] = [];
afterAll(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function generate(capabilities: ProCapability[], cloud?: "aws" | "azure" | "gcp") {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-server-gin-"));
  roots.push(root);
  return generateProject({
    schemaVersion: 2,
    name: "orders-api",
    projectType: "pro-backend",
    pro: { stack: "go-gin", requestedCapabilities: capabilities, resolvedCapabilities: resolveProCapabilities(capabilities), ...(cloud ? { cloud } : {}) },
    installDependencies: false,
    initializeGit: false,
  }, { cwd: root });
}

const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

const LEGACY_PATHS = [
  "internal/httpserver", "internal/auth", "internal/jobs", "internal/cache", "internal/events",
  "internal/flags", "internal/storage", "internal/search", "internal/telemetry", "internal/authorization",
  "internal/idempotency", "internal/locks", "sqlc.yaml", "k8s/base/migrations",
];

describe("server.gin core", () => {
  let project: string;
  beforeAll(async () => {
    project = await generate([]);
  }, 120_000);

  it("pins Go, Gin and pgx exactly and keeps an anchor for capability dependencies", async () => {
    const goMod = await read(project, "go.mod");
    expect(goMod).toContain("github.com/gin-gonic/gin v1.12.0\n");
    expect(goMod).toContain("github.com/jackc/pgx/v5 v5.13.0\n");
    expect(goMod).toContain("// @praxis:dependencies");
    const dockerfile = await read(project, "Dockerfile");
    expect(dockerfile).toMatch(/^FROM golang:1\.27\.5-alpine3\.25@sha256:[0-9a-f]{64} AS build$/m);
    expect(dockerfile).toMatch(/^FROM gcr\.io\/distroless\/static-debian13:nonroot@sha256:[0-9a-f]{64}$/m);
    expect(dockerfile).toContain("ENV GOFLAGS=-mod=readonly");
    expect(dockerfile).toContain("USER 65532:65532");
    expect(dockerfile).toContain('HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 CMD ["/api", "healthcheck"]');
  });

  it("lays the project out as config, platform, http and modules, with no 1.x folder", async () => {
    for (const file of [
      "cmd/api/main.go", "cmd/api/routes.go", "cmd/api/openapi_test.go", "cmd/migrate/main.go",
      "internal/config/config.go", "internal/config/config_test.go",
      "internal/platform/lifecycle/lifecycle.go", "internal/platform/logger/logger.go",
      "internal/platform/database/database.go", "internal/platform/database/migrate.go",
      "internal/platform/locks/locks.go", "internal/platform/idempotency/store.go",
      "internal/http/server.go", "internal/http/errors.go", "internal/http/health.go", "internal/http/idempotency.go",
      "internal/http/limits.go", "internal/http/security.go", "internal/http/pagination.go", "internal/http/validation.go",
      "db/migrations.go", "db/migrations/000001_core.up.sql", "openapi/openapi.yaml",
      ".go-arch-lint.yml", "praxis.architecture.json", "AGENTS.md", "ARCHITECTURE.md",
    ]) expect(existsSync(path.join(project, file)), file).toBe(true);
    for (const legacy of LEGACY_PATHS) expect(existsSync(path.join(project, legacy)), legacy).toBe(false);
  });

  it("keeps every anchor the capabilities and generators write at", async () => {
    const main = await read(project, "cmd/api/main.go");
    for (const anchor of ["imports", "config", "platform", "shutdown", "startup"]) expect(main).toContain(`// @praxis:${anchor}`);
    const routes = await read(project, "cmd/api/routes.go");
    expect(routes).toContain("// @praxis:module-dependencies");
    expect(routes).toContain("api := engine.Group(httpx.APIPrefix)");
    expect(routes).toContain("// @praxis:routes");
    const server = await read(project, "internal/http/server.go");
    for (const anchor of ["imports", "middleware-first", "middleware"]) expect(server).toContain(`// @praxis:${anchor}`);
    const config = await read(project, "internal/config/config.go");
    for (const anchor of ["config-shape", "config"]) expect(config).toContain(`// @praxis:${anchor}`);
    const openapi = await read(project, "openapi/openapi.yaml");
    for (const anchor of ["openapi-paths", "openapi-schemas", "openapi-responses"]) expect(openapi).toContain(`@praxis:${anchor}`);
  });

  it("serves the health probes under /api/v1/health without a trailing slash", async () => {
    const health = await read(project, "internal/http/health.go");
    expect(health).toContain('LivePath    = "/api/v1/health/live"');
    expect(health).toContain('ReadyPath   = "/api/v1/health/ready"');
    expect(health).toContain('StartupPath = "/api/v1/health/startup"');
    expect(await read(project, "internal/http/server.go")).toContain('const APIPrefix = "/api/v1"');
  });

  it("runs migrations as their own command, never at API start", async () => {
    const main = await read(project, "cmd/api/main.go");
    expect(main).not.toContain("Migrate(");
    const migrate = await read(project, "internal/platform/database/migrate.go");
    expect(migrate).toContain("pg_advisory_lock");
    expect(migrate).toContain("schema_versions");
    const compose = await read(project, "docker-compose.yml");
    expect(compose).toContain('entrypoint: ["/migrate"]');
    expect(compose).toContain("condition: service_completed_successfully");
    expect(compose).not.toContain("migrate/migrate");
  });

  it("finishes idempotency in PostgreSQL: fingerprint, stored response, 409 on reuse and expiry", async () => {
    const middleware = await read(project, "internal/http/idempotency.go");
    expect(middleware).toContain("func Fingerprint(method, uri string, body []byte) string");
    expect(middleware).toContain('"idempotency_key_reused"');
    expect(middleware).toContain('"idempotency_request_in_progress"');
    const store = await read(project, "internal/platform/idempotency/store.go");
    expect(store).toContain("PurgeExpired");
    expect(await read(project, "db/migrations/000001_core.up.sql")).toContain("idempotency_keys");
    const locks = await read(project, "internal/platform/locks/locks.go");
    expect(locks).toContain("func (l *Locks) TryWithLock(");
    expect(locks).toContain("func (l *Locks) WithLock(");
  });

  it("uses the environment names every server stack shares, read only in internal/config", async () => {
    const example = await read(project, ".env.example");
    for (const name of ["APP_ENV", "PORT", "DATABASE_URL", "CORS_ORIGIN", "TRUSTED_PROXIES", "RATE_LIMIT_MAX", "AUTH_RATE_LIMIT_MAX",
      "HTTP_BODY_LIMIT_BYTES", "IDEMPOTENCY_TTL_SECONDS", "SHUTDOWN_DRAIN_TIMEOUT_MS", "LOG_LEVEL"]) {
      expect(example, name).toMatch(new RegExp(`^${name}=`, "m"));
    }
    expect(await read(project, "internal/http/server.go")).not.toContain("os.Getenv");
  });

  it("ships the production evidence: secret, image and IaC scans, SBOM and the operations runbook", async () => {
    const ci = (await read(project, ".github/workflows/ci.yml")).toLowerCase();
    for (const gate of ["gitleaks", "trivy", "checkov", "syft", "go-arch-lint", "govulncheck"]) expect(ci, gate).toContain(gate);
    const operations = (await read(project, "docs/operations.md")).toLowerCase();
    for (const topic of ["backup", "restore", "rollback", "secret rotation", "disaster recovery", "production-readiness"]) {
      expect(operations, topic).toContain(topic);
    }
  });

  it("records the Gin layers and writes go-arch-lint rules from them", async () => {
    const record = JSON.parse(await read(project, "praxis.architecture.json")) as { stack: string; layers: { id: string }[] };
    expect(record.stack).toBe("gin");
    expect(record.layers.map((layer) => layer.id)).toEqual(["root", "config", "platform", "http", "modules", "jobs", "db"]);
    const rules = await read(project, ".go-arch-lint.yml");
    expect(rules).toContain("deepScan: false");
    expect(rules).toContain("internal/http/**");
  });
});

describe("server.gin capabilities on the layout", () => {
  let project: string;
  beforeAll(async () => {
    project = await generate([...proCapabilities], "aws");
  }, 180_000);

  it("writes no 1.x folder with every capability", () => {
    for (const legacy of LEGACY_PATHS) expect(existsSync(path.join(project, legacy)), legacy).toBe(false);
  });

  it("mounts the auth, social, roles and realtime modules from cmd/api/routes.go", async () => {
    const routes = await read(project, "cmd/api/routes.go");
    expect(routes).toContain("\tauth.Register(api, authentication)\n");
    expect(routes).toContain("\tsocial.Register(api, social.NewService(deps.Config.Social))\n");
    expect(routes).toContain("\troles.Register(api, roles.NewService(roles.NewRepository(deps.DB)), authentication)\n");
    expect(routes).toContain("\trealtime.Register(engine, realtime.NewRedisHub(deps.Cache.Client()), deps.Config.Realtime.Origins)\n");
  });

  it("issues HS256 JWTs in the auth module and verifies them in internal/http", async () => {
    expect(await read(project, "go.mod")).toContain("github.com/golang-jwt/jwt/v5 v5.4.0\n");
    const tokens = await read(project, "internal/modules/auth/tokens.go");
    expect(tokens).toContain("jwt.NewWithClaims(jwt.SigningMethodHS256");
    expect(tokens).toContain("jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()})");
    expect(existsSync(path.join(project, "internal/http/auth.go"))).toBe(true);
    expect(await read(project, "db/migrations/000002_auth.up.sql")).toMatch(/CREATE TABLE/);
    // Quoted and commented, so a secret scanner does not join the empty value to the next line.
    expect(await read(project, ".env.example")).toMatch(/^JWT_SIGNING_KEY="" # required in production/m);
  });

  it("keeps social sign-in on golang.org/x/oauth2 and roles on Casbin", async () => {
    const goMod = await read(project, "go.mod");
    expect(goMod).toContain("golang.org/x/oauth2 v0.38.0\n");
    expect(goMod).not.toContain("markbates/goth");
    expect(goMod).toContain("github.com/casbin/casbin/v2 v2.135.0\n");
    expect(await read(project, "internal/http/authorize.go")).toContain("casbin.NewEnforcer(definition)");
    expect(existsSync(path.join(project, "db/migrations/000003_roles.up.sql"))).toBe(true);
  });

  it("puts each adapter in internal/platform and registers it with the lifecycle", async () => {
    const main = await read(project, "cmd/api/main.go");
    expect(main).toContain("cache.New(cfg.Redis)");
    expect(main).toContain("lifecycle.Register(lc, errortracking.New(cfg.Sentry))");
    expect(main).toContain("lifecycle.Register(lc, telemetry.New(cfg.Telemetry))");
    expect(await read(project, "internal/platform/events/events.go")).toContain("kgo.NewClient(options...)");
    expect(await read(project, "internal/platform/search/search.go")).toContain("elasticsearch.New(options...)");
    expect(await read(project, "internal/platform/storage/storage.go")).toContain("s3.NewPresignClient(client)");
    expect(await read(project, "internal/platform/flags/flags.go")).toContain("openfeature.NewClient(");
    expect(await read(project, "internal/platform/mailer/mailer.go")).toContain("DialAndSendWithContext");
  });

  it("routes jobs through the worker by task type", async () => {
    const worker = await read(project, "cmd/worker/main.go");
    expect(worker).toContain("mux.HandleFunc(example.TypeProcess, example.HandleProcess)");
    expect(worker).toContain("mux.HandleFunc(notifications.TypeSendEmail, notifications.SendEmailHandler(mail))");
    expect(worker).toContain("// @praxis:jobs");
    expect(await read(project, "cmd/scheduler/main.go")).toContain("// @praxis:schedules");
    expect(await read(project, "cmd/seed/main.go")).toContain("ON CONFLICT (key) DO UPDATE");
  });

  it("adds HTTP middleware at the anchors: metrics and traces first, audit after the request ID", async () => {
    const server = await read(project, "internal/http/server.go");
    expect(server).toContain('engine.GET("/metrics", gin.WrapH(promhttp.Handler()))');
    expect(server).toContain("engine.Use(otelgin.Middleware(cfg.Telemetry.ServiceName))");
    expect(server).toContain("engine.Use(auditTrail(opts.Log))");
    const audit = await read(project, "internal/http/audit.go");
    expect(audit).toContain('"event_type", "audit.http_mutation"');
    expect(audit).not.toContain("Request.Body");
  });

  it("composes the API on port 8080 with its migrate service and shared settings", async () => {
    const compose = await read(project, "docker-compose.yml");
    expect(compose).toContain('PORT: "8080"');
    expect(compose).toContain('entrypoint: ["/migrate"]');
    expect(compose).toContain("SMTP_HOST: mailpit");
    expect(compose).toContain("KAFKA_BROKERS: redpanda:9092");
    expect(await read(project, "ops/prometheus/prometheus.yml")).toContain("api:8080");
  });

  it("runs migrations in a Kubernetes init container from the API image", async () => {
    const deployment = await read(project, "k8s/base/deployment.yaml");
    expect(deployment).toContain("initContainers:");
    expect(deployment).toContain('command: ["/migrate"]');
    expect(existsSync(path.join(project, "k8s/base/migrations"))).toBe(false);
  });
});
