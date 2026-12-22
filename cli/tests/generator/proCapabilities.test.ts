import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ProCapability, ProStack, resolveProCapabilities } from "../../src/config/pro";
import { generateProject } from "../../src/generator/generate";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

async function generate(stack: ProStack, capabilities: ProCapability[]) {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-pro-capability-"));
  roots.push(root);
  return generateProject({
    schemaVersion: 2,
    name: "capability-api",
    projectType: "pro-backend",
    pro: {
      stack,
      requestedCapabilities: capabilities,
      resolvedCapabilities: resolveProCapabilities(capabilities),
    },
    installDependencies: false,
    initializeGit: false,
  }, { cwd: root });
}

describe("Pro capability parity", () => {
  it.each(["python-django", "go-gin"] as const)(
    "wires JWT authentication into the %s runtime",
    async (stack) => {
      const destination = await generate(stack, ["jwt-auth"]);
      const environment = await readFile(path.join(destination, ".env.example"), "utf8");
      expect(environment).toContain("JWT_SIGNING_KEY=");

      if (stack === "python-django") {
        expect(await readFile(path.join(destination, "pyproject.toml"), "utf8"))
          .toContain("djangorestframework-simplejwt==5.5.1");
        const settings = await readFile(path.join(destination, "config/settings/base.py"), "utf8");
        expect(settings).toContain("JWTAuthentication");
        // Required in production (core.config.require), at least 32 characters (the secret-name guard).
        expect(settings).toContain('app_config.require(\n    os.environ, "JWT_SIGNING_KEY", APP_CONFIG');
        expect(settings).toContain('"BLACKLIST_AFTER_ROTATION": True');
        expect(settings).toContain('"rest_framework_simplejwt.token_blacklist"');
        expect(settings).toContain('"modules.auth"');
        expect(await readFile(path.join(destination, "config/urls.py"), "utf8")).toContain('path("", include("modules.auth.urls")),');
        const urls = await readFile(path.join(destination, "modules/auth/urls.py"), "utf8");
        expect(urls).toContain('path("api/v1/auth/token",');
        expect(urls).toContain('path("api/v1/auth/token/refresh",');
        expect(urls).toContain('path("api/v1/auth/token/revoke",');
        expect(urls).toContain('path("api/v1/me",');
      } else {
        expect(await readFile(path.join(destination, "go.mod"), "utf8"))
          .toContain("github.com/golang-jwt/jwt/v5 v5.3.1");
        const jwt = await readFile(path.join(destination, "internal/auth/jwt.go"), "utf8");
        expect(jwt).toContain("jwt.NewWithClaims");
        expect(jwt).toContain("jwt.WithValidMethods");
        expect(jwt).toContain("sub");
        expect(jwt).toContain("IssuePair");
        expect(jwt).toContain("RotateRefresh");
        expect(jwt).toContain("RevocationStore");
        expect(await readFile(path.join(destination, "db/migrations/000002_jwt.up.sql"), "utf8"))
          .toContain("revoked_jwt");
        const router = await readFile(path.join(destination, "internal/httpserver/router.go"), "utf8");
        expect(router).toContain('router.GET("/api/v1/auth/me"');
        expect(router).toContain("auth.RequireBearer");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "leaves no JWT artifacts in a minimal %s project",
    async (stack) => {
      const destination = await generate(stack, []);
      expect(await readFile(path.join(destination, ".env.example"), "utf8"))
        .not.toContain("JWT_SIGNING_KEY");
      if (stack === "go-gin") {
        await expect(readFile(path.join(destination, "internal/auth/jwt.go"), "utf8"))
          .rejects.toMatchObject({ code: "ENOENT" });
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires social authentication into the %s runtime",
    async (stack) => {
      const destination = await generate(stack, ["social-auth"]);
      const environment = await readFile(path.join(destination, ".env.example"), "utf8");
      expect(environment).toContain("OAUTH_GITHUB_CLIENT_ID=");
      expect(environment).toContain("OAUTH_GITHUB_CLIENT_SECRET=");
      expect(environment).toContain("OAUTH_GOOGLE_CLIENT_ID=");

      if (stack === "python-django") {
        expect(await readFile(path.join(destination, "pyproject.toml"), "utf8"))
          .toContain("django-allauth[socialaccount]==65.23.2");
        const settings = await readFile(path.join(destination, "config/settings/base.py"), "utf8");
        expect(settings).toContain('"allauth.socialaccount.providers.github"');
        expect(settings).toContain('"allauth.socialaccount.providers.google"');
        expect(settings).toContain("SOCIALACCOUNT_PROVIDERS");
        const urls = await readFile(path.join(destination, "config/urls.py"), "utf8");
        expect(urls).toContain('path("api/v1/auth/social/", include("allauth.urls"))');
        expect(urls).toContain("from django.urls import include, path");
      } else {
        const module = await readFile(path.join(destination, "go.mod"), "utf8");
        expect(module).toContain("github.com/markbates/goth v1.82.0");
        const social = await readFile(path.join(destination, "internal/httpserver/social.go"), "utf8");
        expect(social).toContain("github.New");
        expect(social).toContain("google.New");
        expect(social).toContain("CompleteUserAuth");
        expect(social).toContain("SESSION_SECRET");
        expect(await readFile(path.join(destination, "internal/httpserver/router.go"), "utf8"))
          .toContain("registerSocialRoutes");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires fine-grained authorization into the authenticated %s runtime",
    async (stack) => {
      const destination = await generate(stack, ["fine-grained-auth"]);
      expect(await readFile(path.join(destination, ".env.example"), "utf8"))
        .toContain("JWT_SIGNING_KEY=");
      if (stack === "python-django") {
        const permissions = await readFile(path.join(destination, "core/http/permissions.py"), "utf8");
        expect(permissions).toContain("class HasScopedPermission");
        expect(permissions).toContain("required_permissions");
        expect(await readFile(path.join(destination, "config/settings/base.py"), "utf8"))
          .toContain('"DEFAULT_PERMISSION_CLASSES": ["core.http.permissions.HasScopedPermission"]');
      } else {
        expect(await readFile(path.join(destination, "go.mod"), "utf8"))
          .toContain("github.com/casbin/casbin/v2");
        const authorization = await readFile(path.join(destination, "internal/authorization/casbin.go"), "utf8");
        expect(authorization).toContain("casbin.NewEnforcer");
        expect(authorization).toContain("Enforce");
        expect(authorization).toContain("auth.SubjectKey");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires asynchronous email into the %s worker and local SMTP stack",
    async (stack) => {
      const destination = await generate(stack, ["email-tasks"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("axllent/mailpit:v1.27.8");
      expect(compose).toContain("SMTP_HOST: mailpit");
      expect(compose).toContain("worker:");
      expect(await readFile(path.join(destination, ".env.example"), "utf8"))
        .toContain("EMAIL_FROM=noreply@example.com");
      if (stack === "python-django") {
        const task = await readFile(path.join(destination, "modules/notifications/tasks.py"), "utf8");
        expect(task).toContain("send_mail");
        expect(task).toContain("autoretry_for");
        expect(await readFile(path.join(destination, "config/settings/base.py"), "utf8"))
          .toContain("EMAIL_HOST");
      } else {
        expect(await readFile(path.join(destination, "go.mod"), "utf8"))
          .toContain("github.com/wneessen/go-mail v0.8.1");
        const task = await readFile(path.join(destination, "internal/jobs/email.go"), "utf8");
        expect(task).toContain("TypeEmail");
        expect(task).toContain("DialAndSendWithContext");
        expect(await readFile(path.join(destination, "cmd/worker/main.go"), "utf8"))
          .toContain("jobs.HandleEmail");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires Redis-backed realtime WebSockets into the %s runtime",
    async (stack) => {
      const destination = await generate(stack, ["realtime"]);
      expect(await readFile(path.join(destination, "docker-compose.yml"), "utf8"))
        .toContain("redis:8.8-alpine");
      if (stack === "python-django") {
        const project = await readFile(path.join(destination, "pyproject.toml"), "utf8");
        expect(project).toContain("channels==4.3.2");
        expect(project).toContain("channels-redis==4.3.0");
        expect(await readFile(path.join(destination, "config/asgi.py"), "utf8"))
          .toContain("ProtocolTypeRouter");
        expect(await readFile(path.join(destination, "core/http/realtime.py"), "utf8"))
          .toContain("group_send");
      } else {
        const module = await readFile(path.join(destination, "go.mod"), "utf8");
        expect(module).toContain("github.com/coder/websocket v1.8.14");
        const realtime = await readFile(path.join(destination, "internal/httpserver/realtime.go"), "utf8");
        expect(realtime).toContain("websocket.Accept");
        expect(realtime).toContain("Subscribe");
        expect(realtime).toContain("Publish");
        expect(await readFile(path.join(destination, "internal/httpserver/router.go"), "utf8"))
          .toContain("registerRealtimeRoute");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires Kafka event streaming into the %s runtime and local broker",
    async (stack) => {
      const destination = await generate(stack, ["kafka"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("docker.redpanda.com/redpandadata/redpanda:v25.3.6");
      expect(compose).toContain("KAFKA_BROKERS: redpanda:9092");
      expect(compose).toContain("rpk cluster health");
      expect(await readFile(path.join(destination, ".env.example"), "utf8"))
        .toContain("KAFKA_BROKERS=localhost:19092");
      if (stack === "python-django") {
        expect(await readFile(path.join(destination, "pyproject.toml"), "utf8"))
          .toContain("confluent-kafka==2.12.2");
        const events = await readFile(path.join(destination, "core/platform/events.py"), "utf8");
        expect(events).toContain("Producer");
        expect(events).toContain("Consumer");
      } else {
        expect(await readFile(path.join(destination, "go.mod"), "utf8"))
          .toContain("github.com/twmb/franz-go v1.21.6");
        const events = await readFile(path.join(destination, "internal/events/kafka.go"), "utf8");
        expect(events).toContain("kgo.NewClient");
        expect(events).toContain("ProduceSync");
        expect(events).toContain("PollFetches");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires feature flags into the %s runtime",
    async (stack) => {
      const destination = await generate(stack, ["feature-flags"]);
      if (stack === "python-django") {
        expect(await readFile(path.join(destination, "pyproject.toml"), "utf8"))
          .toContain("django-waffle==5.0.0");
        expect(await readFile(path.join(destination, "config/settings/base.py"), "utf8"))
          .toContain('"waffle"');
        expect(await readFile(path.join(destination, "core/platform/flags.py"), "utf8"))
          .toContain("flag_is_active");
      } else {
        expect(await readFile(path.join(destination, "go.mod"), "utf8"))
          .toContain("github.com/open-feature/go-sdk v1.18.0");
        const flags = await readFile(path.join(destination, "internal/flags/flags.go"), "utf8");
        expect(flags).toContain("openfeature.NewClient");
        expect(flags).toContain("BooleanValue");
      }
      expect(await readFile(path.join(destination, "docker-compose.yml"), "utf8"))
        .not.toContain("feature-flags:");
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "adds an explicit idempotent seed command for %s",
    async (stack) => {
      const destination = await generate(stack, ["seed-data"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("seed:");
      expect(compose).toContain('profiles: ["tools"]');
      if (stack === "python-django") {
        const seed = await readFile(path.join(destination, "core/management/commands/seed.py"), "utf8");
        // Created once, never reset (as on Express).
        expect(seed).toContain("get_or_create");
        expect(seed).toContain("SEED_ADMIN_PASSWORD");
        expect(compose).toContain('command: ["python", "manage.py", "seed"]');
      } else {
        const seed = await readFile(path.join(destination, "cmd/seed/main.go"), "utf8");
        expect(seed).toContain("ON CONFLICT");
        expect(seed).toContain("SEED_METADATA_VALUE");
        expect(compose).toContain('entrypoint: ["/seed"]');
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "adds centralized ELK logging for %s",
    async (stack) => {
      const destination = await generate(stack, ["elk"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("docker.elastic.co/logstash/logstash:9.5.0");
      expect(compose).toContain("docker.elastic.co/kibana/kibana:9.5.0");
      expect(compose).toContain("docker.elastic.co/beats/filebeat:9.5.0");
      expect(compose).toContain("logs-elasticsearch");
      expect(await readFile(path.join(destination, "ops/elk/logstash.conf"), "utf8"))
        .toContain('index => "praxis-%{+YYYY.MM.dd}"');
      expect(await readFile(path.join(destination, "ops/elk/filebeat.yml"), "utf8"))
        .toContain("*-json.log");
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "adds Prometheus-backed synthetic monitoring for %s",
    async (stack) => {
      const destination = await generate(stack, ["synthetic-monitoring"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("prom/blackbox-exporter:v0.28.0");
      expect(compose).toContain("prom/prometheus:v3.13.2");
      expect(await readFile(path.join(destination, "ops/blackbox.yml"), "utf8"))
        .toContain("valid_status_codes: [200]");
      const prometheus = await readFile(path.join(destination, "ops/prometheus/prometheus.yml"), "utf8");
      expect(prometheus).toContain("blackbox-http");
      expect(prometheus).toContain(stack === "python-django" ? "api:8000" : "api:8080");
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "adds opt-in load testing for %s",
    async (stack) => {
      const destination = await generate(stack, ["load-testing"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("load-test:");
      expect(compose).toContain('profiles: ["tools"]');
      if (stack === "python-django") {
        expect(compose).toContain("locustio/locust:2.43.3");
        expect(await readFile(path.join(destination, "pyproject.toml"), "utf8"))
          .toContain("locust==2.43.3");
        const scenario = await readFile(path.join(destination, "ops/load/locustfile.py"), "utf8");
        expect(scenario).toContain("constant_throughput");
        expect(scenario).toContain("/api/v1/health/live");
      } else {
        expect(compose).toContain("grafana/k6:1.3.0");
        const scenario = await readFile(path.join(destination, "ops/load/k6.js"), "utf8");
        expect(scenario).toContain("thresholds");
        expect(scenario).toContain("http_req_failed");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "adds privacy-safe compliance audit events for %s",
    async (stack) => {
      const destination = await generate(stack, ["compliance-audit"]);
      const controls = await readFile(path.join(destination, "ops/compliance/controls.md"), "utf8");
      expect(controls).toContain("SOC 2");
      expect(controls).toContain("retention");
      expect(await readFile(path.join(destination, "ops/compliance/audit-event.schema.json"), "utf8"))
        .toContain('"request_id"');
      if (stack === "python-django") {
        const audit = await readFile(path.join(destination, "core/http/audit.py"), "utf8");
        expect(audit).toContain('"event_type": "audit.http_mutation"');
        expect(audit).not.toContain("request.body");
        expect(await readFile(path.join(destination, "config/settings/base.py"), "utf8"))
          .toContain('"core.http.middleware.RequestIdMiddleware",\n    "core.http.audit.AuditMiddleware",');
      } else {
        const audit = await readFile(path.join(destination, "internal/httpserver/audit.go"), "utf8");
        expect(audit).toContain('"audit.http_mutation"');
        expect(audit).not.toContain("Request.Body");
        expect(await readFile(path.join(destination, "internal/httpserver/router.go"), "utf8"))
          .toContain("auditTrail(log)");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires Redis into the %s runtime and local Compose stack",
    async (stack) => {
      const destination = await generate(stack, ["redis-cache"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("redis:8.8-alpine");
      expect(compose).toContain('["CMD", "redis-cli", "ping"]');
      expect(compose).toContain("condition: service_healthy");
      expect(await readFile(path.join(destination, ".env.example"), "utf8"))
        .toContain("REDIS_URL=redis://localhost:6379/0");
      expect(compose).toContain("      REDIS_URL: redis://redis:6379/0");
      expect(compose).toContain('"127.0.0.1:${REDIS_PORT:-6379}:6379"');

      if (stack === "python-django") {
        expect(await readFile(path.join(destination, "pyproject.toml"), "utf8"))
          .toContain("django-redis==7.0.0");
        expect(await readFile(path.join(destination, "config/settings/base.py"), "utf8"))
          .toContain("django_redis.cache.RedisCache");
      } else {
        expect(await readFile(path.join(destination, "go.mod"), "utf8"))
          .toContain("github.com/redis/go-redis/v9 v9.21.0");
        expect(await readFile(path.join(destination, "internal/cache/redis.go"), "utf8"))
          .toContain("client.Ping");
        expect(await readFile(path.join(destination, "cmd/api/main.go"), "utf8"))
          .toContain("cache.Open");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "leaves no Redis artifacts in a minimal %s project",
    async (stack) => {
      const destination = await generate(stack, []);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).not.toContain("redis:8.8-alpine");
      expect(await readFile(path.join(destination, ".env.example"), "utf8"))
        .not.toContain("REDIS_URL");
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires background workers into the %s runtime and Compose stack",
    async (stack) => {
      const destination = await generate(stack, ["background-jobs"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("worker:");
      expect(compose).toContain("condition: service_healthy");
      expect(compose).toContain("REDIS_URL: redis://redis:6379/0");

      if (stack === "python-django") {
        expect(await readFile(path.join(destination, "pyproject.toml"), "utf8"))
          .toContain("celery==5.6.3");
        expect(await readFile(path.join(destination, "config/celery.py"), "utf8"))
          .toContain("autodiscover_tasks");
        expect(await readFile(path.join(destination, "modules/example/tasks.py"), "utf8"))
          .toContain('"autoretry_for"');
      } else {
        expect(await readFile(path.join(destination, "go.mod"), "utf8"))
          .toContain("github.com/hibiken/asynq v0.26.0");
        expect(await readFile(path.join(destination, "cmd/worker/main.go"), "utf8"))
          .toContain("server.Run");
        expect(await readFile(path.join(destination, "internal/jobs/tasks.go"), "utf8"))
          .toContain("MaxRetry");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires scheduled jobs into the %s runtime and Compose stack",
    async (stack) => {
      const destination = await generate(stack, ["scheduled-jobs"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("scheduler:");
      expect(compose).toContain("condition: service_healthy");

      if (stack === "python-django") {
        expect(compose).toContain('"beat"');
        expect(await readFile(path.join(destination, "config/settings/base.py"), "utf8"))
          .toContain("CELERY_BEAT_SCHEDULE");
      } else {
        expect(compose).toContain('entrypoint: ["/scheduler"]');
        expect(await readFile(path.join(destination, "cmd/scheduler/main.go"), "utf8"))
          .toContain("scheduler.Register");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires Sentry into the %s runtime without adding a local service",
    async (stack) => {
      const destination = await generate(stack, ["sentry"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).not.toContain("sentry:");
      expect(await readFile(path.join(destination, ".env.example"), "utf8"))
        .toContain("SENTRY_DSN=");

      if (stack === "python-django") {
        expect(await readFile(path.join(destination, "pyproject.toml"), "utf8"))
          .toContain("sentry-sdk[django]");
        expect(await readFile(path.join(destination, "config/settings/base.py"), "utf8")).toContain("configure_sentry(");
        const sentry = await readFile(path.join(destination, "core/platform/sentry.py"), "utf8");
        expect(sentry).toContain("send_default_pii=False");
        expect(sentry).toContain("traces_sample_rate");
      } else {
        expect(await readFile(path.join(destination, "go.mod"), "utf8"))
          .toContain("github.com/getsentry/sentry-go");
        const main = await readFile(path.join(destination, "cmd/api/main.go"), "utf8");
        expect(main).toContain("sentry.Init");
        expect(main).toContain("sentry.Flush");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires Prometheus metrics into the %s runtime and local Compose stack",
    async (stack) => {
      const destination = await generate(stack, ["prometheus"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("prom/prometheus:v3.13.2");
      expect(compose).toContain("prometheus-data:/prometheus");
      expect(compose).toContain("condition: service_healthy");
      expect(compose).toContain("http://localhost:9090/-/ready");
      expect(await readFile(path.join(destination, "ops/prometheus/prometheus.yml"), "utf8"))
        .toContain(stack === "python-django" ? "api:8000" : "api:8080");
      expect(await readFile(path.join(destination, "ops/prometheus/alerts.yml"), "utf8"))
        .toContain("PraxisApiDown");

      if (stack === "python-django") {
        expect(await readFile(path.join(destination, "pyproject.toml"), "utf8"))
          .toContain("django-prometheus==2.5.0");
        expect(await readFile(path.join(destination, "config/settings/base.py"), "utf8"))
          .toContain("django_prometheus.middleware.PrometheusBeforeMiddleware");
        expect(await readFile(path.join(destination, "config/urls.py"), "utf8"))
          .toContain('path("", include("django_prometheus.urls")),  # GET /metrics, outside /api/v1');
      } else {
        expect(await readFile(path.join(destination, "go.mod"), "utf8"))
          .toContain("github.com/prometheus/client_golang v1.24.1");
        expect(await readFile(path.join(destination, "internal/httpserver/router.go"), "utf8"))
          .toContain('router.GET("/metrics", gin.WrapH(promhttp.Handler()))');
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "leaves no Prometheus artifacts in a minimal %s project",
    async (stack) => {
      const destination = await generate(stack, []);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).not.toContain("prom/prometheus");
      await expect(readFile(path.join(destination, "ops/prometheus/prometheus.yml"), "utf8"))
        .rejects.toMatchObject({ code: "ENOENT" });
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires OpenTelemetry into the %s runtime and local Collector",
    async (stack) => {
      const destination = await generate(stack, ["opentelemetry"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("otel/opentelemetry-collector-contrib:0.153.0");
      expect(compose).toContain("OTEL_EXPORTER_OTLP_ENDPOINT: http://otel-collector:4318");
      expect(compose).toContain('test: ["CMD", "/otelcol-contrib", "--version"]');
      const collector = await readFile(path.join(destination, "ops/otel-collector.yml"), "utf8");
      expect(collector).toContain("health_check:");
      expect(collector).toContain("endpoint: 0.0.0.0:13133");

      if (stack === "python-django") {
        const project = await readFile(path.join(destination, "pyproject.toml"), "utf8");
        expect(project).toContain("opentelemetry-sdk==1.45.2");
        expect(project).toContain("opentelemetry-instrumentation-django==0.66b2");
        expect(await readFile(path.join(destination, "core/platform/telemetry.py"), "utf8"))
          .toContain("OTLPSpanExporter");
        expect(await readFile(path.join(destination, "config/asgi.py"), "utf8"))
          .toContain("configure_telemetry");
      } else {
        const goModule = await readFile(path.join(destination, "go.mod"), "utf8");
        expect(goModule).toContain("go.opentelemetry.io/otel v1.47.0");
        expect(goModule).toContain("go.opentelemetry.io/contrib/instrumentation/github.com/gin-gonic/gin/otelgin");
        expect(await readFile(path.join(destination, "internal/telemetry/telemetry.go"), "utf8"))
          .toContain("otlptracehttp.New");
        expect(await readFile(path.join(destination, "internal/httpserver/router.go"), "utf8"))
          .toContain('otelgin.Middleware("capability-api")');
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "leaves no OpenTelemetry artifacts in a minimal %s project",
    async (stack) => {
      const destination = await generate(stack, []);
      expect(await readFile(path.join(destination, "docker-compose.yml"), "utf8"))
        .not.toContain("otel-collector");
      await expect(readFile(path.join(destination, "ops/otel-collector.yml"), "utf8"))
        .rejects.toMatchObject({ code: "ENOENT" });
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires Nginx into the %s local production topology",
    async (stack) => {
      const destination = await generate(stack, ["nginx"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("nginx:1.30.3-alpine");
      expect(compose).toContain("./ops/nginx.conf:/etc/nginx/nginx.conf:ro");
      expect(compose).toContain("condition: service_healthy");
      expect(compose).toContain("http://127.0.0.1/nginx-health");
      const config = await readFile(path.join(destination, "ops/nginx.conf"), "utf8");
      expect(config).toContain(stack === "python-django" ? "server api:8000" : "server api:8080");
      expect(config).toContain("proxy_set_header X-Request-ID");
      expect(config).toContain("client_max_body_size 2m");
      expect(config).toContain("add_header X-Content-Type-Options nosniff always");
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "leaves no Nginx artifacts in a minimal %s project",
    async (stack) => {
      const destination = await generate(stack, []);
      expect(await readFile(path.join(destination, "docker-compose.yml"), "utf8"))
        .not.toContain("nginx:");
      await expect(readFile(path.join(destination, "ops/nginx.conf"), "utf8"))
        .rejects.toMatchObject({ code: "ENOENT" });
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires object storage into the %s runtime and local Compose stack",
    async (stack) => {
      const destination = await generate(stack, ["object-storage"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("versity/versitygw:v1.12.0");
      expect(compose).toContain("object-storage-data:/data");
      expect(compose).toContain("mkdir -p /data/praxis");
      expect(compose).toContain("http://localhost:7070/health");
      expect(compose).toContain("S3_ENDPOINT: http://object-storage:7070");
      expect(await readFile(path.join(destination, ".env.example"), "utf8"))
        .toContain("S3_BUCKET=praxis");

      if (stack === "python-django") {
        const project = await readFile(path.join(destination, "pyproject.toml"), "utf8");
        expect(project).toContain("django-storages[s3]==1.14.6");
        expect(project).toContain("boto3==1.43.55");
        expect(await readFile(path.join(destination, "config/settings/base.py"), "utf8"))
          .toContain("storages.backends.s3.S3Storage");
      } else {
        expect(await readFile(path.join(destination, "go.mod"), "utf8"))
          .toContain("github.com/aws/aws-sdk-go-v2/service/s3 v1.106.2");
        expect(await readFile(path.join(destination, "internal/storage/s3.go"), "utf8"))
          .toContain("options.UsePathStyle = true");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "leaves no object-storage artifacts in a minimal %s project",
    async (stack) => {
      const destination = await generate(stack, []);
      expect(await readFile(path.join(destination, "docker-compose.yml"), "utf8"))
        .not.toContain("versity/versitygw");
      expect(await readFile(path.join(destination, ".env.example"), "utf8"))
        .not.toContain("S3_BUCKET");
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "wires Elasticsearch search into the %s runtime and local Compose stack",
    async (stack) => {
      const destination = await generate(stack, ["search"]);
      const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
      expect(compose).toContain("docker.elastic.co/elasticsearch/elasticsearch:9.5.0");
      expect(compose).toContain("elasticsearch-data:/usr/share/elasticsearch/data");
      expect(compose).toContain("_cluster/health?wait_for_status=yellow");
      expect(compose).toContain("ELASTICSEARCH_URL: http://elasticsearch:9200");
      expect(await readFile(path.join(destination, ".env.example"), "utf8"))
        .toContain("ELASTICSEARCH_URL=http://localhost:9200");

      if (stack === "python-django") {
        expect(await readFile(path.join(destination, "pyproject.toml"), "utf8"))
          .toContain("django-elasticsearch-dsl==9.0");
        expect(await readFile(path.join(destination, "config/settings/base.py"), "utf8"))
          .toContain("ELASTICSEARCH_DSL");
      } else {
        expect(await readFile(path.join(destination, "go.mod"), "utf8"))
          .toContain("github.com/elastic/go-elasticsearch/v9 v9.5.0");
        const adapter = await readFile(path.join(destination, "internal/search/elasticsearch.go"), "utf8");
        expect(adapter).toContain("elasticsearch.New(elasticsearch.WithAddresses(address))");
        expect(adapter).toContain("client.Ping");
      }
    },
  );

  it.each(["python-django", "go-gin"] as const)(
    "leaves no search artifacts in a minimal %s project",
    async (stack) => {
      const destination = await generate(stack, []);
      expect(await readFile(path.join(destination, "docker-compose.yml"), "utf8"))
        .not.toContain("docker.elastic.co/elasticsearch");
      expect(await readFile(path.join(destination, ".env.example"), "utf8"))
        .not.toContain("ELASTICSEARCH_URL");
    },
  );
});
