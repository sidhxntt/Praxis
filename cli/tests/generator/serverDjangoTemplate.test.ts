import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateProject } from "../../src/generator/generate";

/**
 * server.django (spec 5.3): the Django/DRF backend on the layout contract.
 * These read the generated files; the runtime harness (scripts/runtime) runs
 * the same projects against PostgreSQL and the capability specs.
 */

const roots: string[] = [];
const projects: Record<string, string> = {};

async function generate(name: string, capabilities: string[], auth: "none" | "jwt" = "none"): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-server-django-"));
  roots.push(root);
  return generateProject({
    schemaVersion: 4,
    name,
    shape: "backend",
    backend: { architecture: "server", stack: "django", auth: { provider: auth }, capabilities: { requested: capabilities } },
    installDependencies: false,
    initializeGit: false,
  } as never, { cwd: root });
}

beforeAll(async () => {
  projects.minimal = await generate("payments-api", []);
  projects.jobs = await generate("jobs-api", ["background-jobs", "scheduled-jobs", "email-tasks", "sentry", "prometheus", "opentelemetry", "realtime", "compliance-audit"], "jwt");
}, 120_000);

afterAll(async () => {
  await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
});

const read = (project: string, file: string) => readFile(path.join(projects[project], file), "utf8");

describe("server.django layout", () => {
  it("has the composition root, typed config, platform, http and modules layers", () => {
    for (const file of [
      "config/settings/base.py", "config/urls.py", "config/asgi.py", "config/wsgi.py", "config/runtime.py", "config/gunicorn.py", "config/healthcheck.py",
      "core/config.py",
      "core/platform/lifecycle.py", "core/platform/database.py", "core/platform/idempotency.py", "core/platform/locks.py", "core/platform/logging.py",
      "core/http/middleware.py", "core/http/errors.py", "core/http/health.py", "core/http/pagination.py", "core/http/urls.py",
      "core/migrations/0001_idempotency_keys.py", "modules/__init__.py",
      "modules/README.md", "core/platform/README.md", "core/http/README.md",
      "tests/test_health.py", "tests/test_contract.py", "tests/test_http.py", "tests/test_config.py", "tests/integration/test_platform.py",
    ]) {
      expect(existsSync(path.join(projects.minimal, file)), file).toBe(true);
    }
    // The 1.x core/ files are gone: their code moved into the layers.
    for (const file of ["core/views.py", "core/middleware.py", "core/errors.py", "core/idempotency.py", "core/locks.py", "core/urls.py"]) {
      expect(existsSync(path.join(projects.minimal, file)), file).toBe(false);
    }
  });

  it("reads the environment only through the typed config, with the shared names", async () => {
    const base = await read("minimal", "config/settings/base.py");
    expect(base).toContain("APP_CONFIG = app_config.load_config(os.environ, ENVIRONMENT)");
    expect(base).toContain("APPEND_SLASH = False");
    const config = await read("minimal", "core/config.py");
    for (const name of ["DATABASE_URL", "CORS_ORIGIN", "PORT", "HTTP_ADDRESS", "TRUSTED_PROXIES", "RATE_LIMIT_MAX", "AUTH_RATE_LIMIT_MAX", "IDEMPOTENCY_TTL_SECONDS", "HEALTH_CHECK_TIMEOUT_MS", "SHUTDOWN_DRAIN_TIMEOUT_MS"]) {
      expect(config, name).toContain(`"${name}"`);
    }
    const env = await read("minimal", ".env.example");
    expect(env).toContain("DATABASE_URL=\n");
    expect(env).not.toContain("DATABASE_HOST");
    expect(env).toMatch(/^CORS_ORIGIN=?$/m);
  });

  it("orders the middleware: health first, then request ID, access log, headers, CORS, limits, idempotency", async () => {
    const base = await read("minimal", "config/settings/base.py");
    const order = [
      "core.http.health.HealthProbeMiddleware",
      "core.http.middleware.RequestIdMiddleware",
      "core.http.middleware.AccessLogMiddleware",
      "django.middleware.security.SecurityMiddleware",
      "core.http.middleware.SecurityHeadersMiddleware",
      "corsheaders.middleware.CorsMiddleware",
      "core.http.middleware.RateLimitMiddleware",
      "core.http.middleware.BodyLimitMiddleware",
      "core.http.middleware.IdempotencyMiddleware",
    ].map((name) => base.indexOf(`"${name}"`));
    expect(order.every((index) => index > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("serves the health probes at the shared paths, with no trailing slash", async () => {
    const urls = await read("minimal", "core/http/urls.py");
    for (const probe of ["live", "ready", "startup"]) expect(urls).toContain(`path("api/v1/health/${probe}",`);
    const health = await read("minimal", "core/http/health.py");
    expect(health).toContain(`f'{{"status":"{body}"}}'`);
    const openapi = await read("minimal", "openapi/openapi.yaml");
    expect(openapi).toContain("/api/v1/health/live:");
    expect(openapi).not.toMatch(/\/api\/v1\/health\/live\/:/);
  });

  it("never migrates at web start: the image's command serves, a one-shot service migrates", async () => {
    const dockerfile = await read("minimal", "Dockerfile");
    expect(dockerfile).toContain('CMD ["gunicorn", "-c", "config/gunicorn.py", "config.asgi:application"]');
    expect(dockerfile).toContain('HEALTHCHECK');
    expect(dockerfile).toContain("USER 10001:10001");
    expect(dockerfile).toMatch(/^FROM python:3\.13\.\d+-slim-trixie AS runtime$/m);
    expect(dockerfile).not.toContain("migrate --noinput &&");
    const compose = await read("minimal", "docker-compose.yml");
    expect(compose).toContain('  migrate:\n    build:\n      context: .\n    command: ["python", "manage.py", "migrate", "--noinput"]');
    expect(compose).toContain("      migrate:\n        condition: service_completed_successfully");
    expect(compose).toContain("DATABASE_URL: postgresql://app:app@postgres:5432/app");
    expect(compose).not.toMatch(/api:[\s\S]*command: \["sh", "-c"/);
  });

  it("finishes idempotency in PostgreSQL and refuses a reused key", async () => {
    const store = await read("minimal", "core/platform/idempotency.py");
    expect(store).toContain("ON CONFLICT (scope, key) DO UPDATE SET");
    const middleware = await read("minimal", "core/http/middleware.py");
    expect(middleware).toContain('"idempotency_key_reused"');
    expect(middleware).toContain('"idempotency_request_in_progress"');
    expect(middleware).toContain('replay[REPLAYED_HEADER] = "true"');
    const migration = await read("minimal", "core/migrations/0001_idempotency_keys.py");
    expect(migration).toContain("CREATE TABLE idempotency_keys");
  });

  it("writes the error envelope with code, message, details and requestId", async () => {
    const errors = await read("minimal", "core/http/errors.py");
    expect(errors).toContain('body: dict[str, Any] = {"status": error.status, "code": error.code, "message": error.message}');
    expect(errors).toContain('body["requestId"] = request_id');
    expect(errors).toContain("def not_found(request: HttpRequest");
    expect(await read("minimal", "config/urls.py")).toContain('handler404 = "core.http.errors.not_found"');
  });

  it("enforces the layers with import-linter contracts written from the record", async () => {
    const pyproject = await read("minimal", "pyproject.toml");
    expect(pyproject).toContain('"import-linter==2.18"');
    expect(pyproject).toContain('architecture = "lint-imports"');
    for (const id of ["praxis-layer-config", "praxis-layer-platform", "praxis-layer-http", "praxis-flow-views", "praxis-data-access"]) {
      expect(pyproject, id).toContain(`id = "${id}"`);
    }
    const record = JSON.parse(await read("minimal", "praxis.architecture.json"));
    expect(record).toMatchObject({ stack: "django", enforcement: { tool: "import-linter", config: "pyproject.toml", command: "pdm run architecture" } });
    expect(record.commands).toMatchObject({ test: "pdm run test", "test:integration": "pdm run test-integration", contract: "pdm run schema-check", migrate: "pdm run migrate" });
  });

  it("runs the checks in CI the record names, against PostgreSQL", async () => {
    const ci = await read("minimal", ".github/workflows/ci.yml");
    for (const step of ["pdm run format-check", "pdm run lint", "pdm run typecheck", "pdm run architecture", "pdm run schema-check", "pdm run test", "pdm run migrate", "pdm run test-integration", "pdm run pip-audit", "manage.py check --deploy", "verify --fast"]) {
      expect(ci, step).toContain(step);
    }
    expect(ci).toContain("DATABASE_URL: postgresql://app:app@localhost:5432/app");
    expect(ci).not.toMatch(/uses: [^@\s]+@v\d/);
  });
});

describe("server.django capabilities", () => {
  it("keep capability code in the layers and feature modules", () => {
    for (const file of [
      "config/celery.py", "modules/example/tasks.py", "modules/notifications/tasks.py", "modules/auth/views.py", "modules/auth/urls.py",
      "core/platform/cache.py", "core/platform/sentry.py", "core/platform/telemetry.py", "core/http/realtime.py", "core/http/audit.py",
    ]) {
      expect(existsSync(path.join(projects.jobs, file)), file).toBe(true);
    }
  });

  it("register adapters with the lifecycle and readiness checks in config/runtime.py", async () => {
    const runtime = await read("jobs", "config/runtime.py");
    expect(runtime).toContain('target.add_check("cache", check_cache)');
    expect(runtime).toContain("target.lifecycle.register(Telemetry())");
  });

  it("mount module routes by dotted name and keep imports sorted", async () => {
    const urls = await read("jobs", "config/urls.py");
    expect(urls).toContain('path("", include("modules.auth.urls")),');
    expect(urls).toContain('path("", include("django_prometheus.urls")),');
    const asgi = await read("jobs", "config/asgi.py");
    expect(asgi.indexOf("from channels.auth import AuthMiddlewareStack")).toBeLessThan(asgi.indexOf("from django.core.asgi import get_asgi_application"));
    expect(asgi).toContain("configure_telemetry()");
  });

  it("schedule the example tick under an advisory lock, with no trailing slash on the rooms", async () => {
    const tasks = await read("jobs", "modules/example/tasks.py");
    expect(tasks).toContain('with try_lock("schedule:example.tick") as acquired:');
    expect(await read("jobs", "config/settings/base.py")).toContain('"example-every-five-minutes": {"task": "example.tick", "schedule": 300.0},');
    expect(await read("jobs", "core/http/realtime.py")).toContain('re_path(r"^ws/v1/rooms/(?P<room>[a-zA-Z0-9_-]{1,64})$"');
  });

  it("ship the JWT routes in the OpenAPI document", async () => {
    const openapi = await read("jobs", "openapi/openapi.yaml");
    for (const route of ["/api/v1/auth/token:", "/api/v1/auth/token/refresh:", "/api/v1/auth/token/revoke:", "/api/v1/me:"]) expect(openapi).toContain(route);
    expect(openapi).toContain("jwtAuth:");
  });

  it("give the CI production check what each capability requires", async () => {
    const ci = await read("jobs", ".github/workflows/ci.yml");
    expect(ci).toContain("JWT_SIGNING_KEY: ci-only-jwt-signing-key-at-least-32-bytes-long");
    expect(ci).toContain("REDIS_URL: redis://localhost:6379/0");
  });
});
