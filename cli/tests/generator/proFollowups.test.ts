import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ProCapability,
  ProStack,
  proCapabilities,
  resolveProCapabilities,
} from "../../src/config/pro";
import { ProPraxisConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";

// Every capability that runs without a cloud account: the all-capability local stack.
const LOCAL = proCapabilities.filter(
  (capability) => !["terraform", "edge-protection", "database-resilience", "disaster-recovery"]
    .includes(capability),
);

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function generate(stack: ProStack, requested: ProCapability[]): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-pro-followups-"));
  roots.push(root);
  const config: ProPraxisConfig = {
    schemaVersion: 2,
    name: "followup-api",
    projectType: "pro-backend",
    pro: {
      stack,
      requestedCapabilities: requested,
      resolvedCapabilities: resolveProCapabilities(requested),
    },
    installDependencies: false,
    initializeGit: false,
  };
  return generateProject(config, { cwd: root });
}

async function read(destination: string, file: string): Promise<string> {
  return readFile(path.join(destination, file), "utf8");
}

async function allFiles(directory: string, relative = ""): Promise<string[]> {
  const names: string[] = [];
  for (const entry of await readdir(path.join(directory, relative), { withFileTypes: true })) {
    const name = path.join(relative, entry.name);
    if (entry.isDirectory()) names.push(...await allFiles(directory, name));
    else names.push(name);
  }
  return names;
}

describe("object storage uses a pullable S3-compatible server", () => {
  it.each(["python-django", "go-gin"] as const)(
    "%s ships no MinIO image, service or endpoint anywhere",
    async (stack) => {
      const destination = await generate(stack, LOCAL);
      for (const file of await allFiles(destination)) {
        expect(`${file}: ${(await read(destination, file)).toLowerCase()}`).not.toMatch(/minio/);
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "%s runs Versity Gateway in Compose with a pre-created bucket and a real health check",
    async (stack) => {
      const destination = await generate(stack, ["object-storage"]);
      const compose = await read(destination, "docker-compose.yml");
      expect(compose).toContain("image: versity/versitygw:v1.12.0");
      expect(compose).toContain("mkdir -p /data/praxis && exec versitygw --port :7070 --health /health");
      expect(compose).toContain("http://localhost:7070/health");
      expect(compose).toContain("S3_ENDPOINT: http://object-storage:7070");
      expect(compose).toContain('"127.0.0.1:${S3_PORT:-7070}:7070"');
      expect(compose).toMatch(/ {6}object-storage:\n {8}condition: service_healthy/);
      expect(await read(destination, ".env.example")).toContain("S3_ENDPOINT=http://localhost:7070");
    },
  );

  it("mirrors the gateway into Kubernetes as a non-root, read-only StatefulSet", async () => {
    const destination = await generate("go-gin", ["object-storage", "kubernetes"]);
    const manifest = await read(destination, "k8s/base/object-storage.yaml");
    expect(manifest).toContain("image: versity/versitygw:v1.12.0");
    expect(manifest).toContain("runAsNonRoot: true");
    expect(manifest).toContain("readOnlyRootFilesystem: true");
    expect(manifest).toContain("path: /health");
    expect(manifest).toContain("configMapKeyRef: { name: app-config, key: S3_BUCKET }");
    expect(await read(destination, "k8s/base/kustomization.yaml")).toContain("- object-storage.yaml");
    expect(await read(destination, "k8s/base/configmap.yaml"))
      .toContain("S3_ENDPOINT: http://object-storage:7070");
  });

  it("signs Django presigned URLs with SigV4 and path-style addressing for custom endpoints", async () => {
    const settings = await read(await generate("python-django", ["object-storage"]), "config/settings/base.py");
    expect(settings).toContain('"signature_version": "s3v4"');
    expect(settings).toContain('"addressing_style": "path" if S3_ENDPOINT else None');
  });
});

describe("health and server runtime", () => {
  it("answers Django readiness with 503 when a dependency fails", async () => {
    const health = await read(await generate("python-django", []), "core/http/health.py");
    expect(health).toContain('return 503, "unavailable"');
    // A failed or timed-out check is "not ready", never a server error.
    expect(health).toContain("error = future.exception()");
    expect(health).toContain('log.warning("readiness check timed out"');
  });

  it("disables the gunicorn control socket the app user cannot create", async () => {
    const dockerfile = await read(await generate("python-django", []), "Dockerfile");
    expect(dockerfile).toContain("--no-control-socket");
  });

  it("uses a threads pool for Celery on macOS hosts, where prefork fails every task", async () => {
    const celery = await read(await generate("python-django", ["background-jobs"]), "config/celery.py");
    expect(celery).toContain('if sys.platform == "darwin":\n    app.conf.worker_pool = "threads"');
  });

  it("keeps production settings type-clean without relying on star-imported modules", async () => {
    const production = await read(
      await generate("python-django", ["jwt-auth", "social-auth"]),
      "config/settings/production.py",
    );
    expect(production).not.toMatch(/(^|[^."(])os\.getenv/m);
    // Production guards live in the typed config (core/config.py), not in star-imported settings.
    expect(production).not.toContain("SIMPLE_JWT");
  });
});

describe("Go capability wiring", () => {
  it("registers middleware before routes, since gin applies Use only to later routes", async () => {
    const router = await read(await generate("go-gin", LOCAL), "internal/httpserver/router.go");
    const firstRoute = router.indexOf("router.GET(");
    for (const middleware of ["otelgin.Middleware(", "requestMetrics()", "sentryRecovery()"]) {
      expect(router.indexOf(middleware)).toBeGreaterThan(0);
      expect(router.indexOf(middleware)).toBeLessThan(firstRoute);
    }
  });

  it("rotates refresh tokens atomically and exposes revocation", async () => {
    const destination = await generate("go-gin", ["jwt-auth"]);
    const jwt = await read(destination, "internal/auth/jwt.go");
    expect(jwt).toContain("first, err := store.Revoke(ctx, claims.ID, claims.ExpiresAt.Time)");
    expect(jwt).not.toContain("store.IsRevoked(ctx, claims.ID)");
    expect(await read(destination, "internal/auth/postgres.go")).toContain("tag.RowsAffected() == 1");
    expect(await read(destination, "internal/httpserver/router.go"))
      .toContain('router.POST("/api/v1/auth/token/revoke"');
    expect(await read(destination, "cmd/api/main.go")).toContain("auth.CheckConfiguration()");
  });

  it("requires a session secret and ignores a caller-supplied OAuth state", async () => {
    const destination = await generate("go-gin", ["social-auth"]);
    const social = await read(destination, "internal/httpserver/social.go");
    expect(social).toContain('query.Del("state")');
    expect(social).toContain("SESSION_SECRET must contain at least 32 characters");
    expect(social).toContain("Secure:   !localEnvironment()");
    expect(await read(destination, "internal/httpserver/router.go"))
      .toContain("if err := registerSocialRoutes(router); err != nil {");
  });

  it("shares one Redis client across realtime connections and accepts text frames only", async () => {
    const realtime = await read(await generate("go-gin", ["realtime"]), "internal/httpserver/realtime.go");
    expect(realtime.match(/redis\.NewClient/g)).toHaveLength(1);
    expect(realtime.indexOf("redis.NewClient")).toBeLessThan(realtime.indexOf("func realtimeHandler"));
    expect(realtime).toContain("^[A-Za-z0-9_-]{1,64}$");
    expect(realtime).toContain("websocket.StatusUnsupportedData");
    expect(realtime).toContain("case <-ctx.Done():");
  });

  it("enables SMTP AUTH when a username is configured", async () => {
    const email = await read(await generate("go-gin", ["email-tasks"]), "internal/jobs/email.go");
    expect(email).toContain("mail.WithSMTPAuth(mail.SMTPAuthAutoDiscover)");
  });

  it("evaluates feature flags from FEATURE_FLAGS through a real OpenFeature provider", async () => {
    const destination = await generate("go-gin", ["feature-flags"]);
    expect(await read(destination, "internal/flags/flags.go")).toContain("memprovider.NewInMemoryProvider");
    expect(await read(destination, "cmd/api/main.go")).toContain("flags.Configure()");
    expect(await read(destination, ".env.example")).toContain("FEATURE_FLAGS=");
  });

  it("fails closed when the authorization policy cannot be built", async () => {
    const casbin = await read(
      await generate("go-gin", ["fine-grained-auth"]),
      "internal/authorization/casbin.go",
    );
    expect(casbin).toContain("enforcer, enforcerErr = casbin.NewEnforcer(modelDefinition)");
    expect(casbin).toContain('if subject == "" || err != nil {');
  });
});

describe("observability endpoints", () => {
  it("serves Django metrics at /metrics, the path Prometheus scrapes", async () => {
    const destination = await generate("python-django", ["prometheus"]);
    expect(await read(destination, "config/urls.py"))
      .toContain('path("", include("django_prometheus.urls")),');
    expect(await read(destination, "ops/prometheus/prometheus.yml")).toContain("metrics_path: /metrics");
  });

  it("installs the ASGI instrumentation Django needs to trace requests under Uvicorn", async () => {
    const project = await read(await generate("python-django", ["opentelemetry"]), "pyproject.toml");
    expect(project).toContain('"opentelemetry-instrumentation-asgi==0.66b2"');
  });
});

describe("local Compose and proxy hardening", () => {
  it.each(["python-django", "go-gin"] as const)(
    "%s publishes every Compose port on loopback only",
    async (stack) => {
      const compose = await read(await generate(stack, LOCAL), "docker-compose.yml");
      const published = [...compose.matchAll(/^\s+- "([^"]+:\d+)"$/gm)].map((match) => match[1]);
      expect(published.length).toBeGreaterThan(5);
      for (const port of published) expect(port).toMatch(/^127\.0\.0\.1:/);
    },
  );

  it("creates the Kafka topic before the API starts", async () => {
    const compose = await read(await generate("go-gin", ["kafka"]), "docker-compose.yml");
    expect(compose).toContain("rpk topic create application-events");
    expect(compose).toMatch(/ {6}kafka-init:\n {8}condition: service_completed_successfully/);
  });

  it("lets Prometheus and the blackbox probe reach Django by its Compose host name", async () => {
    const compose = await read(await generate("python-django", ["prometheus"]), "docker-compose.yml");
    expect(compose).toContain("ALLOWED_HOSTS: localhost,127.0.0.1,api");
  });

  it.each(["python-django", "go-gin"] as const)(
    "%s nginx hides every metrics path and upgrades only WebSocket requests",
    async (stack) => {
      const nginx = await read(await generate(stack, ["nginx"]), "ops/nginx.conf");
      expect(nginx).toMatch(/location \/metrics \{\n\s+return 404;/);
      expect(nginx).toContain("map $http_upgrade $connection_upgrade");
      expect(nginx).toContain("proxy_set_header Connection $connection_upgrade;");
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "%s probes nginx over IPv4, where it listens (busybox wget resolves localhost to ::1)",
    async (stack) => {
      const compose = await read(await generate(stack, ["nginx"]), "docker-compose.yml");
      expect(compose).toContain('"http://127.0.0.1/nginx-health"');
      expect(compose).not.toContain("http://localhost/nginx-health");
    },
  );

  it("answers Django Kubernetes probes before the Host check, so they need no Host header", async () => {
    const destination = await generate("python-django", ["kubernetes"]);
    const deployment = await read(destination, "k8s/base/deployment.yaml");
    for (const probe of ["startup", "ready", "live"]) {
      expect(deployment).toContain(`httpGet: { path: /api/v1/health/${probe}, port: http }`);
    }
    expect(await read(destination, "k8s/base/configmap.yaml")).toMatch(/ALLOWED_HOSTS: api,/);
  });

  it("hides metrics and forwards WebSocket upgrades in the Kubernetes nginx", async () => {
    const nginx = await read(await generate("go-gin", ["nginx", "kubernetes"]), "k8s/base/nginx.yaml");
    expect(nginx).toContain("location /metrics { return 404; }");
    expect(nginx).toContain("proxy_set_header Connection $connection_upgrade;");
  });

  it.each(["python-django", "go-gin"] as const)(
    "%s only echoes short, plain request IDs",
    async (stack) => {
      const destination = await generate(stack, []);
      const middleware = await read(
        destination,
        stack === "go-gin" ? "internal/httpserver/middleware.go" : "core/http/middleware.py",
      );
      expect(middleware).toContain(stack === "go-gin" ? "[A-Za-z0-9._-]{1,128}" : "[A-Za-z0-9._:-]{1,128}");
    },
  );
});
