import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { HEALTH_PATHS, infrastructureTokens, STACK_INFRASTRUCTURE } from "../../src/composer/infrastructure";
import type { TemplateManifest } from "../../src/composer/manifest";
import { CLOUD_PROVIDERS, CloudProvider } from "../../src/config/capabilities";
import { resolveProCapabilities } from "../../src/config/pro";
import { resolveModules } from "../../src/config/resolver";
import { parseConfigV4, PraxisConfigV4, ServerStack } from "../../src/config/v4";
import { toEngineConfig } from "../../src/config/view";
import { generateProject } from "../../src/generator/generate";
import { parseYaml } from "../../src/lifecycle/client/yaml";

/*
 * The language-neutral infrastructure templates (spec 7.4): infra.compose,
 * infra.kubernetes and infra.terraform.* hold one template per artefact; the
 * stack differences are the parameter table in src/composer/infrastructure.ts.
 * scripts/runtime/infra.mjs validates the output with kubeconform, Checkov,
 * tflint and terraform validate; these tests pin the structure.
 */

const templates = path.resolve(__dirname, "../../templates");
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

interface Options {
  shape?: "backend" | "fullstack";
  auth?: "none" | "jwt" | "clerk" | "supabase";
  requested?: string[];
  kubernetes?: boolean;
  terraform?: CloudProvider | null;
}

function record(stack: ServerStack, options: Options = {}): PraxisConfigV4 {
  const shape = options.shape ?? "backend";
  return parseConfigV4({
    schemaVersion: 4,
    name: "orders",
    shape,
    ...(stack === "express" || shape === "fullstack" ? { packageManager: "npm" } : {}),
    backend: {
      architecture: "server",
      stack,
      auth: { provider: options.auth ?? (stack === "express" ? "jwt" : "none") },
      capabilities: { requested: options.requested ?? [] },
      infrastructure: { kubernetes: options.kubernetes ?? false, terraform: options.terraform ?? null },
    },
    ...(shape === "fullstack" ? { frontend: { framework: "next" } } : {}),
  });
}

async function generate(stack: ServerStack, options: Options = {}): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-infra-"));
  roots.push(root);
  return generateProject({ ...record(stack, options), installDependencies: false, initializeGit: false } as never, { cwd: root });
}

function files(directory: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(directory)) {
    const full = path.join(directory, entry);
    if (statSync(full).isDirectory()) out.push(...files(full).map((file) => path.join(entry, file)));
    else out.push(entry);
  }
  return out;
}

const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

type ComposeService = {
  build?: { context?: string; dockerfile?: string; target?: string };
  image?: string;
  command?: unknown;
  entrypoint?: unknown;
  ports?: string[];
  depends_on?: Record<string, { condition: string }>;
  healthcheck?: { test: string[] };
  environment?: Record<string, string>;
};

describe("one template per artefact", () => {
  it("ships the Compose, Kubernetes and Terraform templates under their 2.0 module IDs, live", () => {
    for (const id of ["infra.compose", "infra.kubernetes", "infra.terraform.shared", ...CLOUD_PROVIDERS.map((cloud) => `infra.terraform.${cloud}`)]) {
      const manifest = JSON.parse(readFileSync(path.join(templates, id, "manifest.json"), "utf8")) as TemplateManifest;
      expect(manifest.id).toBe(id);
      expect(manifest.status).toBeUndefined();
    }
    for (const retired of ["pro.compose", "pro.kubernetes", "pro.terraform.shared", "pro.terraform.aws"]) {
      expect(existsSync(path.join(templates, retired)), retired).toBe(false);
    }
    // server.express no longer writes its own Compose file.
    expect(files(path.join(templates, "server.express")).some((file) => file.endsWith("docker-compose.yml"))).toBe(false);
  });

  it("has one docker-compose.yml and one API Deployment for every stack", () => {
    expect(files(path.join(templates, "infra.compose")).filter((file) => file.endsWith("docker-compose.yml")))
      .toEqual(["files/compose/docker-compose.yml"]);
    expect(files(path.join(templates, "infra.kubernetes")).filter((file) => file.endsWith("deployment.yaml")))
      .toEqual(["files/common/k8s/base/deployment.yaml"]);
    // No overlay of the Compose and Kubernetes templates is chosen by stack, except the
    // load-testing tool (k6 on Gin and Express, Locust on Django). Gin's migrations are
    // embedded in its image's /migrate since phase 3.
    const byStack = (id: string) => ((JSON.parse(readFileSync(path.join(templates, id, "manifest.json"), "utf8")) as TemplateManifest).overlays ?? [])
      .filter((overlay) => overlay.stack || overlay.proStack).map((overlay) => `${overlay.source} (${overlay.stack ?? overlay.proStack})`);
    expect(byStack("infra.compose")).toEqual([]);
    expect(byStack("infra.kubernetes").sort()).toEqual([
      "files/load-testing-k6 (express)", "files/load-testing-k6 (gin)", "files/load-testing-locust (django)",
    ]);
  });

  it("gives every stack a row, with the probe paths spec 5.5 fixes", () => {
    expect(Object.keys(STACK_INFRASTRUCTURE).sort()).toEqual(["django", "express", "gin"]);
    expect(HEALTH_PATHS).toEqual({ live: "/api/v1/health/live", ready: "/api/v1/health/ready", startup: "/api/v1/health/startup" });
    expect(STACK_INFRASTRUCTURE.express.port).toBe(4000);
    expect(STACK_INFRASTRUCTURE.django.port).toBe(8000);
    expect(STACK_INFRASTRUCTURE.gin.port).toBe(8080);
  });

  it("names the missing parameter when a template needs one a stack lacks", () => {
    const tokens = infrastructureTokens(toEngineConfig(record("express")));
    expect(tokens.backendPort()).toBe("4000");
    // Express runs its worker, scheduler and seed from the API image, whose entrypoint is node.
    expect(tokens.composeWorkerEntrypoint()).toBe('    entrypoint: ["/nodejs/bin/node", "dist/jobs/worker.js"]\n');
    expect(tokens.kubernetesSeedCommand()).toBe('["/nodejs/bin/node", "dist/seed/prisma/seed.js"]');
    const row = STACK_INFRASTRUCTURE.express as { jobs?: unknown };
    const jobs = row.jobs;
    try {
      delete row.jobs;
      expect(() => tokens.composeWorkerCommand()).toThrow(/express row of the infrastructure parameters .* has no background processes/);
    } finally {
      row.jobs = jobs;
    }
    // Frontend-only projects have no infrastructure parameters.
    expect(infrastructureTokens(toEngineConfig(parseConfigV4({
      schemaVersion: 4, name: "site", shape: "frontend", packageManager: "npm", frontend: { framework: "vite" },
    })))).toEqual({});
  });
});

describe("infra.compose", () => {
  it.each([
    ["express", "backend"],
    ["express", "fullstack"],
    ["django", "backend"],
    ["gin", "backend"],
  ] as const)("writes %s (%s) a Compose file that migrates once, then starts the API on 127.0.0.1", async (stack, shape) => {
    const project = await generate(stack, { shape });
    const text = await read(project, "docker-compose.yml");
    expect(text).not.toMatch(/\{\{\w+\}\}/);
    const compose = parseYaml(text) as { name?: string; services: Record<string, ComposeService>; volumes: Record<string, unknown> };
    const { api, postgres, migrate } = compose.services;
    expect(postgres.image).toBe("postgres:17.12-alpine");
    expect(Object.keys(compose.volumes)).toEqual(["postgres-data"]);
    const port = STACK_INFRASTRUCTURE[stack].port;
    expect(api.ports?.[0]).toMatch(new RegExp(`^127\\.0\\.0\\.1:(${port}|\\$\\{API_PORT:-${port}\\}):${port}$`));
    for (const service of Object.values(compose.services)) {
      for (const published of service.ports ?? []) expect(published).toMatch(/^127\.0\.0\.1:/);
    }
    expect(api.healthcheck?.test.join(" ")).toMatch(/healthcheck/);
    // Every stack migrates in a one-shot service before the API starts, never in its start command.
    expect(api.depends_on).toEqual({ migrate: { condition: "service_completed_successfully" } });
    expect(migrate.depends_on).toEqual({ postgres: { condition: "service_healthy" } });
    expect(api.command).toBeUndefined();
    if (stack === "django") {
      // Django's migrate service runs the API image with manage.py migrate.
      expect(migrate.command).toEqual(["python", "manage.py", "migrate", "--noinput"]);
      expect(migrate.build?.target).toBeUndefined();
      expect(api.environment?.DATABASE_URL).toBe("postgresql://app:app@postgres:5432/app");
    }
    if (stack === "express") {
      // Express builds the migrate job from its image's migrate target and runs the production image.
      expect(migrate.build?.target).toBe("migrate");
      expect(migrate.build?.dockerfile).toBe(shape === "fullstack" ? "backend/Dockerfile" : undefined);
      expect(api.build?.dockerfile).toBe(shape === "fullstack" ? "backend/Dockerfile" : undefined);
      expect(api.environment?.NODE_ENV).toBe("production");
      // The folder names the Compose project, so Express names keep the npm rules.
      expect(compose.name).toBeUndefined();
    } else {
      expect(compose.name).toBe("orders");
    }
    const anchors = [...text.matchAll(/# @praxis:([a-z-]+)/g)].map((match) => match[1]);
    expect(anchors).toEqual(["api-environment", "api-dependencies", "services"]);
  });

  it("adds Redis to Express through the same capability patches Django and Gin use", async () => {
    const project = await generate("express", { requested: ["redis-cache"] });
    const compose = parseYaml(await read(project, "docker-compose.yml")) as { services: Record<string, ComposeService>; volumes: Record<string, unknown> };
    expect(compose.services.redis.image).toBe("redis:8.8.6-alpine");
    expect(compose.services.api.environment?.REDIS_URL).toBe("redis://redis:6379/0");
    expect(compose.services.api.depends_on?.redis).toEqual({ condition: "service_healthy" });
    expect(Object.keys(compose.volumes)).toEqual(["postgres-data", "redis-data"]);
  });

  it.each(["django", "gin"] as const)("gives the %s worker, scheduler and seed job the stack's commands", async (stack) => {
    const project = await generate(stack, { requested: ["scheduled-jobs", "seed-data", "email-tasks"] });
    const { services } = parseYaml(await read(project, "docker-compose.yml")) as { services: Record<string, ComposeService> };
    if (stack === "gin") {
      expect(services.worker.entrypoint).toEqual(["/worker"]);
      expect(services.scheduler.entrypoint).toEqual(["/scheduler"]);
      expect(services.seed.entrypoint).toEqual(["/seed"]);
    } else {
      expect((services.worker.command as string[]).slice(0, 4)).toEqual(["celery", "-A", "config", "worker"]);
      expect((services.scheduler.command as string[]).slice(0, 4)).toEqual(["celery", "-A", "config", "beat"]);
      expect(services.seed.command).toEqual(["python", "manage.py", "seed"]);
    }
    expect(services.worker.environment?.SMTP_HOST).toBe("mailpit");
    expect(services.scheduler.environment?.SMTP_HOST).toBeUndefined();
  });
});

describe("infra.kubernetes on Express", () => {
  it("runs the API image on its port with the shared probes, migrating in an init container from the migrate image", async () => {
    const project = await generate("express", { kubernetes: true });
    for (const file of files(path.join(project, "k8s"))) {
      expect(readFileSync(path.join(project, "k8s", file), "utf8"), file).not.toMatch(/\{\{\w+\}\}/);
    }
    const deployment = parseYaml(await read(project, "k8s/base/deployment.yaml")) as {
      spec: { template: { spec: {
        securityContext: { runAsUser: number };
        initContainers: Array<{ image: string; command: string[]; env: Array<{ name: string }> }>;
        containers: Array<{ image: string; ports: Array<{ containerPort: number }>; env: Array<{ name: string; valueFrom: { secretKeyRef: { key: string } } }>;
          startupProbe: { httpGet: { path: string } }; readinessProbe: { httpGet: { path: string } }; livenessProbe: { httpGet: { path: string } } }>;
      } } };
    };
    const pod = deployment.spec.template.spec;
    expect(pod.securityContext.runAsUser).toBe(65532);
    expect(pod.initContainers[0]).toMatchObject({ image: "praxis-migrate", command: ["prisma", "migrate", "deploy"] });
    expect(pod.initContainers[0].env.map((variable) => variable.name)).toEqual(["DATABASE_URL"]);
    const [api] = pod.containers;
    expect(api.image).toBe("praxis-api");
    expect(api.ports[0].containerPort).toBe(4000);
    expect([api.startupProbe, api.readinessProbe, api.livenessProbe].map((probe) => probe.httpGet.path))
      .toEqual([HEALTH_PATHS.startup, HEALTH_PATHS.ready, HEALTH_PATHS.live]);
    expect(api.env.map((variable) => [variable.name, variable.valueFrom.secretKeyRef.key]))
      .toEqual([["DATABASE_URL", "database-url"], ["JWT_SIGNING_KEY", "jwt-signing-key"]]);
    const kustomization = await read(project, "k8s/base/kustomization.yaml");
    expect(kustomization).toContain("  - name: praxis-migrate\n    newName: ghcr.io/your-org/orders-migrate\n    newTag: latest\n");
    expect(await read(project, "k8s/base/configmap.yaml")).toBe(
      "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: app-config\ndata:\n  NODE_ENV: production\n  PORT: \"4000\"\n  LOG_LEVEL: info\n  TRUSTED_PROXIES: 10.0.0.0/8\n",
    );
    expect(await read(project, "k8s/base/service.yaml")).toContain("targetPort: 4000");
    expect(await read(project, "k8s/README.md")).toContain("The Express API requires `database-url` and `jwt-signing-key`.");
  });

  it.each([
    ["clerk", ["CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"]],
    ["supabase", ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]],
    ["none", []],
  ] as const)("passes the %s auth provider's keys from praxis-secrets", async (auth, names) => {
    const project = await generate("express", { kubernetes: true, auth });
    const deployment = await read(project, "k8s/base/deployment.yaml");
    for (const name of ["DATABASE_URL", ...names]) expect(deployment).toContain(`- name: ${name}\n`);
    expect(deployment).not.toContain(auth === "none" ? "JWT_SIGNING_KEY" : "- name: JWT_SIGNING_KEY");
  });

  it("passes the JWT signing key to every Django workload that loads the settings", async () => {
    const project = await generate("django", { kubernetes: true, auth: "jwt", requested: ["background-jobs", "scheduled-jobs", "seed-data"] });
    for (const file of ["k8s/base/deployment.yaml", "k8s/base/worker.yaml", "k8s/base/scheduler.yaml", "k8s/tools/seed-job.yaml"]) {
      expect(await read(project, file), file).toContain("JWT_SIGNING_KEY");
    }
  });

  it("realises the Kubernetes capabilities and Redis on Express", async () => {
    const project = await generate("express", { kubernetes: true, requested: ["redis-cache", "autoscaling", "high-availability", "cloud-secrets"] });
    const base = files(path.join(project, "k8s/base"));
    for (const file of ["hpa.yaml", "pdb.yaml", "external-secret.yaml", "redis.yaml"]) expect(base, file).toContain(file);
    expect(await read(project, "k8s/base/configmap.yaml")).toContain("  LOG_LEVEL: info\n  REDIS_URL: redis://redis:6379/0\n  TRUSTED_PROXIES");
    expect(await read(project, "k8s/base/deployment.yaml")).toContain("  replicas: 3\n");
  });

  it.each(["express", "django", "gin"] as const)("gives the %s API a preStop sleep that fits, with the drain, in the grace period", async (stack) => {
    const project = await generate(stack, { kubernetes: true });
    const deployment = parseYaml(await read(project, "k8s/base/deployment.yaml")) as {
      spec: { template: { spec: { terminationGracePeriodSeconds: number; containers: Array<{ lifecycle: unknown }> } } };
    };
    const pod = deployment.spec.template.spec;
    // The sleep action, not an exec of sleep: the Express and Gin images are distroless.
    expect(pod.containers[0].lifecycle).toEqual({ preStop: { sleep: { seconds: 5 } } });
    expect(pod.terminationGracePeriodSeconds).toBe(45);
    // Every stack drains for SHUTDOWN_DRAIN_TIMEOUT_MS (10 s by default) after the sleep.
    expect(await read(project, ".env.example")).toContain("SHUTDOWN_DRAIN_TIMEOUT_MS=10000\n");
    expect(5 + 10, "preStop + drain").toBeLessThan(pod.terminationGracePeriodSeconds);
  });

  it("puts a full-stack workspace's manifests, Terraform and .checkov.yaml in backend/, beside the code its CI scans", async () => {
    const project = await generate("express", { shape: "fullstack", terraform: "aws" });
    expect(existsSync(path.join(project, "backend/k8s/base/deployment.yaml"))).toBe(true);
    expect(existsSync(path.join(project, "backend/infra/terraform/main.tf"))).toBe(true);
    expect(existsSync(path.join(project, "k8s"))).toBe(false);
    expect(await read(project, "backend/.checkov.yaml")).toContain("CKV_K8S_21");
    expect(await read(project, "backend/.checkov.yaml")).toContain("CKV2_AWS_11");
    // Compose stays at the root: it runs the frontend too.
    expect(existsSync(path.join(project, "docker-compose.yml"))).toBe(true);
    expect(await read(project, ".github/workflows/backend.yml")).toContain("config_file: backend/.checkov.yaml");
  });
});

describe("infra.terraform.* on Express", () => {
  it.each(CLOUD_PROVIDERS)("writes the %s Terraform with the capabilities Terraform implies", async (cloud) => {
    const project = await generate("express", { terraform: cloud, requested: ["redis-cache", "disaster-recovery"] });
    const directory = path.join(project, "infra/terraform");
    const written = files(directory);
    for (const file of ["main.tf", "variables.tf", "outputs.tf", "versions.tf", "edge.tf", "cache.tf", "disaster-recovery.tf", "README.md"]) {
      expect(written, `${cloud} ${file}`).toContain(file);
    }
    expect(existsSync(path.join(project, "docs/disaster-recovery.md"))).toBe(true);
    for (const file of written) expect(readFileSync(path.join(directory, file), "utf8"), file).not.toMatch(/\{\{\w+\}\}/);
    const config = JSON.parse(await read(project, "praxis.config.json"));
    expect(config.modules).toEqual(expect.arrayContaining(["infra.compose", "infra.kubernetes", "infra.terraform.shared", `infra.terraform.${cloud}`]));
    expect(config.backend.capabilities.resolved).toEqual(expect.arrayContaining(["kubernetes", "terraform", "autoscaling", "edge-protection", "database-resilience"]));
  });

  it("composes the same Terraform for every stack", async () => {
    const express = await generate("express", { terraform: "gcp" });
    const gin = await generate("gin", { terraform: "gcp" });
    const tree = (project: string) => Object.fromEntries(files(path.join(project, "infra/terraform"))
      .map((file) => [file, readFileSync(path.join(project, "infra/terraform", file), "utf8")]));
    expect(tree(express)).toEqual(tree(gin));
  });
});

describe("the Express engine view carries the infrastructure", () => {
  it("resolves the infra modules for Express and keeps every other Express view in the 1.x shape", () => {
    const view = toEngineConfig(record("express", { kubernetes: true, terraform: "azure" }));
    expect(view.projectType === "backend" && view.backend?.server).toEqual({
      requested: [], infrastructure: { kubernetes: true, terraform: "azure" },
    });
    expect(resolveModules(view)).toEqual([
      "server.express", "auth.self-hosted", "infra.compose", "infra.kubernetes", "infra.terraform.shared", "infra.terraform.azure", "foundation.core",
    ]);
    const plain = toEngineConfig(record("express", { requested: ["redis-cache"] }));
    expect(plain.projectType === "backend" && "server" in (plain.backend ?? {})).toBe(false);
  });

  it("keeps the 1.x Pro view for Django and Gin", () => {
    const view = toEngineConfig(record("gin", { kubernetes: true }));
    expect(view).toMatchObject({ projectType: "pro-backend", pro: { resolvedCapabilities: resolveProCapabilities(["kubernetes"]) } });
  });
});

describe("the cloud secret and budget the manifests and Terraform share", () => {
  const manifestKey = async (backend: string) => {
    const secret = parseYaml(await read(backend, "k8s/base/external-secret.yaml")) as { spec: { dataFrom: Array<{ extract: { key: string } }> } };
    return secret.spec.dataFrom[0].extract.key;
  };
  // Where each cloud's Terraform names the application secret.
  const declared = {
    aws: ["main.tf", /resource "aws_secretsmanager_secret" "application" \{\s*name\s*=\s*"([^"]+)"/],
    azure: ["outputs.tf", /output "application_secret_name" \{ value = "([^"]+)" \}/],
    gcp: ["main.tf", /resource "google_secret_manager_secret" "application" \{\s*secret_id\s*=\s*"([^"]+)"/],
  } as const;

  it.each([
    ["express", "backend", "aws", "orders-production/application"],
    ["gin", "backend", "azure", "orders-production-application"],
    ["django", "backend", "gcp", "orders-production-application"],
    ["express", "fullstack", "aws", "orders-production/application"],
  ] as const)("has the %s (%s) ExternalSecret read the secret %s Terraform names", async (stack, shape, cloud, name) => {
    const project = await generate(stack, { shape, terraform: cloud });
    const backend = shape === "fullstack" ? path.join(project, "backend") : project;
    const terraform = (file: string) => read(backend, path.join("infra/terraform", file));
    const [file, pattern] = declared[cloud];
    const local = (await terraform("main.tf")).match(/^ {2}name\s+=\s+"([^"]+)"$/m)![1];
    const environment = (await terraform("variables.tf")).match(/variable "environment" \{[^}]*?default\s*=\s*"([^"]+)"/)![1];
    const resolved = (await terraform(file)).match(pattern)![1].replace("${local.name}", local).replace("${var.environment}", environment);
    expect(resolved).toBe(name);
    expect(await manifestKey(backend)).toBe(name);
    expect(await terraform("README.md")).toContain(`\`${name}\``);
  });

  it("reads a name every cloud's store accepts without Terraform, and documents it", async () => {
    const project = await generate("express", { kubernetes: true, requested: ["cloud-secrets"] });
    expect(existsSync(path.join(project, "infra"))).toBe(false);
    expect(await manifestKey(project)).toBe("orders-production-application");
    expect(await read(project, "k8s/README.md")).toContain("named by `key` in\n`base/external-secret.yaml`");
  });

  it.each(["aws", "azure"] as const)("emails the %s budget alerts to a required budget_contact_email", async (cloud) => {
    const project = await generate("express", { terraform: cloud });
    const main = await read(project, "infra/terraform/main.tf");
    const budget = main.slice(main.indexOf(cloud === "aws" ? 'resource "aws_budgets_budget"' : 'resource "azurerm_consumption_budget_resource_group"'));
    expect(budget.match(/notification \{/g)).toHaveLength(cloud === "aws" ? 2 : 1);
    expect(budget).toContain("[var.budget_contact_email]");
    const variable = (await read(project, "infra/terraform/variables.tf")).split('variable "budget_contact_email"')[1];
    expect(variable).toContain("validation {");
    expect(variable).not.toContain("default");
  });
});

/*
 * Edge protection has two halves that only names, an address or a port connect: the firewall in
 * infra/terraform/edge.tf and the way in to the API in k8s/base/service.yaml. The
 * firewall used to be created and connected to nothing.
 */
describe("edge protection", () => {
  type Resource = {
    kind: string;
    metadata: { name: string; annotations?: Record<string, string> };
    spec: Record<string, unknown> & { type?: string; ports?: Array<{ port: number; targetPort: number; nodePort?: number }>; selector?: Record<string, string> };
  };
  const documents = async (project: string, file: string) =>
    (await read(project, file)).split(/^---$/m).map((text) => parseYaml(text) as Resource);
  const find = (all: Resource[], kind: string, name: string) => all.find((item) => item.kind === kind && item.metadata.name === name)!;
  const edgeOf = (project: string) => read(project, "infra/terraform/edge.tf");
  const ports: Record<ServerStack, number> = { express: 4000, django: 8000, gin: 8080 };

  it.each([
    ["express", "aws"], ["django", "aws"], ["gin", "aws"],
    ["express", "azure"], ["django", "azure"], ["gin", "azure"],
    ["express", "gcp"], ["django", "gcp"], ["gin", "gcp"],
  ] as const)("sends the %s API's traffic on %s through an api-edge Service like the api one", async (stack, cloud) => {
    const project = await generate(stack, { terraform: cloud });
    const services = await documents(project, "k8s/base/service.yaml");
    const edge = find(services, "Service", "api-edge");
    expect(edge.spec.selector).toEqual(find(services, "Service", "api").spec.selector);
    expect(edge.spec.ports).toMatchObject([{ port: 80, targetPort: ports[stack] }]);
    // The api Service itself stays inside the cluster.
    expect(find(services, "Service", "api").spec.type).toBeUndefined();
  });

  it("attaches the AWS web ACL to the load balancer that reaches the api-edge port", async () => {
    const project = await generate("express", { terraform: "aws" });
    const edge = await edgeOf(project);
    expect(edge).toMatch(/resource "aws_wafv2_web_acl_association" "edge" \{[^}]*resource_arn = aws_lb\.edge\[0\]\.arn[^}]*web_acl_arn {2}= aws_wafv2_web_acl\.this\[0\]\.arn/);
    const service = find(await documents(project, "k8s/base/service.yaml"), "Service", "api-edge");
    expect(service.spec.type).toBe("NodePort");
    expect(edge).toContain(`edge_node_port = ${service.spec.ports![0].nodePort}`);
    expect(edge).toMatch(/port {17}= local\.edge_node_port/);
  });

  it("attaches the Azure firewall policy to the gateway that reaches the api-edge address", async () => {
    const project = await generate("express", { terraform: "azure" });
    const edge = await edgeOf(project);
    const gateway = edge.slice(edge.indexOf('resource "azurerm_application_gateway" "edge" {'));
    expect(gateway.slice(0, gateway.indexOf("\n}\n"))).toContain("  firewall_policy_id  = azurerm_web_application_firewall_policy.this[0].id\n");
    // A Front Door profile without an endpoint, a route and an origin protects nothing and is billed.
    expect(edge).not.toContain("azurerm_cdn_frontdoor");
    const service = find(await documents(project, "k8s/base/service.yaml"), "Service", "api-edge");
    const annotation = (name: string) => service.metadata.annotations![`service.beta.kubernetes.io/azure-load-balancer-${name}`];
    expect(service.spec.type).toBe("LoadBalancer");
    expect(annotation("internal")).toBe("true");
    expect(edge).toContain(`edge_origin_address = "${annotation("ipv4")}"`);
    expect(edge).toContain(`name                 = "${annotation("internal-subnet")}"`);
  });

  it("attaches the Google Cloud policy, address and certificate by the names Terraform gives them", async () => {
    const project = await generate("express", { terraform: "gcp" });
    const edge = await edgeOf(project);
    // A backend service without a backend and a URL map receives no traffic.
    expect(edge).not.toContain("google_compute_backend_service");
    for (const resource of ["security_policy", "global_address", "managed_ssl_certificate", "ssl_policy"]) {
      expect(edge).toMatch(new RegExp(`resource "google_compute_${resource}" "(this|edge)" \\{\\n +count += local\\.edge\\n +name += local\\.name\\n`));
    }
    const name = "orders-production";
    const all = await documents(project, "k8s/base/service.yaml");
    const ingress = find(all, "Ingress", "api-edge");
    expect(ingress.metadata.annotations).toMatchObject({
      "kubernetes.io/ingress.class": "gce",
      "kubernetes.io/ingress.allow-http": "false",
      "kubernetes.io/ingress.global-static-ip-name": name,
      "ingress.gcp.kubernetes.io/pre-shared-cert": name,
      "networking.gke.io/v1beta1.FrontendConfig": "api-edge",
    });
    // One default backend: GKE's own default backend would answer without the policy.
    expect(ingress.spec).toEqual({ defaultBackend: { service: { name: "api-edge", port: { name: "http" } } } });
    const service = find(all, "Service", "api-edge");
    expect(JSON.parse(service.metadata.annotations!["cloud.google.com/backend-config"])).toEqual({ default: "api-edge" });
    expect(find(all, "BackendConfig", "api-edge").spec).toMatchObject({
      securityPolicy: { name },
      healthCheck: { requestPath: HEALTH_PATHS.ready, port: 4000 },
    });
    expect(find(all, "FrontendConfig", "api-edge").spec).toEqual({ sslPolicy: name });
    // The API reads the client's address only from proxies it trusts.
    expect(await read(project, "k8s/base/configmap.yaml")).toContain("TRUSTED_PROXIES: 10.0.0.0/8,130.211.0.0/22,35.191.0.0/16");
  });

  it.each(CLOUD_PROVIDERS)("creates nothing on %s, and warns, until its variable is set", async (cloud) => {
    const variable = { aws: "edge_certificate_arn", azure: "edge_certificate_name", gcp: "edge_domain" }[cloud];
    const project = await generate("gin", { terraform: cloud });
    const edge = await edgeOf(project);
    expect(edge).toMatch(new RegExp(`variable "${variable}" \\{[^}]*default {5}= ""`));
    expect(edge).toMatch(new RegExp(`check "edge_protection" \\{\\s+assert \\{\\s+condition {5}= var\\.${variable} != ""\\s+error_message = "Edge protection is off`));
    for (const [, resource] of edge.matchAll(/^(resource "[^"]+" "[^"]+" \{\n(?: {2}#.*\n)* {2}.*)$/gm)) {
      // The role that imports the certificate has to exist before the certificate does.
      if (resource.includes('"key_vault_certificate_importers"')) continue;
      expect(resource).toMatch(/\n {2}count +={1} local\.edge$/);
    }
    expect(await read(project, "infra/terraform/README.md")).toContain(`\`${variable}\``);
  });

  it.each(CLOUD_PROVIDERS)("keeps /metrics private and lets only the %s edge into the API", async (cloud) => {
    const project = await generate("gin", { terraform: cloud, requested: ["prometheus"] });
    expect(await edgeOf(project)).toContain("/metrics");
    // Express matches a route in any letter case, so the firewall must too.
    expect(await edgeOf(project)).toMatch(/"LOWERCASE"|"Lowercase"|\.lower\(\)/);
    const policy = parseYaml(await read(project, "k8s/base/network-policy.yaml")) as { spec: { ingress: Array<{ from: Array<{ ipBlock?: { cidr: string }; namespaceSelector?: unknown }> }> } };
    const from = policy.spec.ingress[0].from;
    expect(from.filter((item) => item.namespaceSelector)).toEqual([]);
    expect(from.flatMap((item) => (item.ipBlock ? [item.ipBlock.cidr] : []))).toEqual({
      aws: ["10.0.10.0/24", "10.0.11.0/24"],
      azure: ["10.10.0.0/20"],
      gcp: ["130.211.0.0/22", "35.191.0.0/16"],
    }[cloud]);
    expect(await read(project, "k8s/README.md")).toContain("ingress from the public\nload balancer");
  });

  it("lets the API reach the subnets of the Azure database and private endpoints", async () => {
    const project = await generate("express", { terraform: "azure" });
    const policy = parseYaml(await read(project, "k8s/base/network-policy.yaml")) as {
      spec: { egress: Array<{ to: Array<{ ipBlock?: { cidr: string } }>; ports?: Array<{ port: number }> }> };
    };
    const rule = policy.spec.egress.find((item) => item.to.some((to) => to.ipBlock))!;
    expect(rule.ports!.map((item) => item.port)).toEqual([5432, 10000, 443]);
    // 10.10.16.0/23 is exactly these two.
    expect(rule.to).toEqual([{ ipBlock: { cidr: "10.10.16.0/23" } }]);
    const main = await read(project, "infra/terraform/main.tf");
    for (const [name, prefix] of [["database", "10.10.16.0/24"], ["private_endpoints", "10.10.17.0/24"]]) {
      expect(main).toMatch(new RegExp(`resource "azurerm_subnet" "${name}" \\{[^}]*address_prefixes += \\["${prefix.replaceAll(".", "\\.")}"\\]`));
    }
    expect(await read(project, "k8s/README.md")).toContain("the database, Redis and storage Terraform creates");
  });

  it("changes nothing in a project with Kubernetes alone", async () => {
    const project = await generate("express", { kubernetes: true });
    expect(await read(project, "k8s/base/service.yaml")).not.toContain("api-edge");
    expect(await read(project, "k8s/base/network-policy.yaml")).toContain("kubernetes.io/metadata.name: ingress-nginx");
    expect(await read(project, "k8s/base/configmap.yaml")).toContain("TRUSTED_PROXIES: 10.0.0.0/8\n");
  });
});
