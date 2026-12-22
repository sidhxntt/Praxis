import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CAPABILITIES } from "../../src/config/capabilities";
import { proCapabilities, resolveProCapabilities } from "../../src/config/pro";
import * as transition from "../../src/config/transition";
import { validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
import { expandDeep, probesForStack, type CapabilitySpec } from "../../src/verify/capabilitySpecs";
import {
  availability,
  composeForSpecs,
  fileOutcome,
  logLines,
  SPECS,
  specComposeServices,
  specComposeTargets,
  specProcesses,
  specServices,
  specsFor,
  // @ts-expect-error -- plain ESM scripts without type declarations
} from "../../scripts/runtime/capabilities/runner.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { GO_PROGRAMS } from "../../scripts/runtime/capabilities/stacks/gin.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { DJANGO_PROGRAMS } from "../../scripts/runtime/capabilities/stacks/django.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { EXPRESS_PROGRAMS } from "../../scripts/runtime/capabilities/stacks/express.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { COMPOSE_TARGETS, EXPRESS_INTEGRATION_CAPABILITIES } from "../../scripts/runtime/targets.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { capabilitiesOf, projectConfig } from "../../scripts/runtime/verify.mjs";

/**
 * The harness side of the capability specs (spec 7.2): every probe a spec
 * names can run on the stacks it applies to, and what a spec checks in the
 * generated files holds for every stack and cloud.
 */

const specs = SPECS as CapabilitySpec[];
const pro = { proCapabilities, recommendedProCapabilities: ["redis-cache"], resolveProCapabilities };
const PROGRAMS: Record<string, Record<string, unknown>> = { gin: GO_PROGRAMS, django: DJANGO_PROGRAMS, express: EXPRESS_PROGRAMS };
/** The integration capabilities Express composes (object storage, search, realtime, Kafka, feature flags). */
const INTEGRATIONS = EXPRESS_INTEGRATION_CAPABILITIES as string[];

const projects: Record<string, string> = {};
let root: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "praxis-capability-specs-"));
  for (const [stack, cloud] of [["go-gin", "aws"], ["python-django", "gcp"], ["go-gin", "azure"]] as const) {
    const config = projectConfig({ id: `specs-${stack === "go-gin" ? "go" : "django"}-${cloud}`, kind: "pro", config: { stack, profile: "all", cloud } }, pro);
    projects[`${stack}:${cloud}`] = await generateProject(validateConfig(config), { cwd: path.join(root, `${stack}-${cloud}`) });
  }
  // Express with the integration capabilities, as the runtime harness generates it.
  const express = (COMPOSE_TARGETS as Array<{ id: string }>).find((target) => target.id === "compose-express-integrations")!;
  projects.express = await generateProject(validateConfig(projectConfig(express, pro)), { cwd: path.join(root, "express") });
}, 120_000);

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("the capability specs in the harness", () => {
  it("exist for all 29 capabilities", () => {
    expect(specs.map((spec) => spec.capability).sort()).toEqual([...CAPABILITIES].sort());
  });

  it("name only programs and commands the stack adapters implement on the stacks the probes run on", () => {
    for (const spec of specs) {
      for (const stack of ["gin", "django", "express"]) {
        // Express runs the specs of the capabilities this build composes there.
        if (stack === "express" && availability(spec.capability, "express", transition).status !== "available") continue;
        for (const probe of probesForStack(spec, stack as "gin", "aws").run) {
          if (probe.kind === "program") expect(PROGRAMS[stack], `${spec.capability} ${probe.id} on ${stack}`).toHaveProperty([probe.program!]);
          if (probe.kind === "command") expect(probe.command, `${spec.capability} ${probe.id}`).toBe("seed");
        }
      }
      // On Express, every capability this build generates there.
      if (availability(spec.capability, "express", transition).status !== "available") continue;
      for (const probe of probesForStack(spec, "express", "aws").run) {
        if (probe.kind === "program") expect(EXPRESS_PROGRAMS, `${spec.capability} ${probe.id} on express`).toHaveProperty([probe.program!]);
      }
    }
  });

  it("have an Express program for every program probe of the integration capabilities", () => {
    for (const capability of INTEGRATIONS) {
      const spec = specs.find((item) => item.capability === capability)!;
      for (const probe of probesForStack(spec, "express").run.filter((item) => item.kind === "program")) {
        expect(EXPRESS_PROGRAMS, `${capability} ${probe.id}`).toHaveProperty([probe.program!]);
        // A program exercises the project's own code, configured as the API is.
        expect(EXPRESS_PROGRAMS[probe.program!]).toContain('from "../src/config/index.js"');
      }
    }
  });

  it("use only the environment variables the generated projects document in .env.example", async () => {
    for (const [key, project] of Object.entries(projects)) {
      const example = await readFile(path.join(project, ".env.example"), "utf8");
      const listed = new Set([...example.matchAll(/^([A-Z0-9_]+)=/gm)].map((match) => match[1]));
      // The Pro projects have every capability; the Express one has the integration capabilities.
      const own = key === "express" ? specs.filter((spec) => INTEGRATIONS.includes(spec.capability)) : specs;
      for (const spec of own) for (const name of Object.keys(spec.env)) expect(listed.has(name), `${spec.capability} ${name} in ${path.basename(project)}`).toBe(true);
    }
  });

  it("use only variables an Express project with the capabilities documents, and name its Compose services", async () => {
    const target = COMPOSE_TARGETS.find((item: { id: string }) => item.id === "compose-express-observability");
    const config = projectConfig(target, pro);
    const capabilities = capabilitiesOf(config);
    expect(capabilities).toEqual(expect.arrayContaining(["sentry", "prometheus", "opentelemetry", "elk", "compliance-audit"]));
    const project = await generateProject(validateConfig(config), { cwd: path.join(root, target.id) });
    const example = await readFile(path.join(project, ".env.example"), "utf8");
    const listed = new Set([...example.matchAll(/^([A-Z0-9_]+)=/gm)].map((match) => match[1]));
    for (const spec of specsFor(capabilities)) for (const key of Object.keys(spec.env)) expect(listed.has(key), `${spec.capability} ${key}`).toBe(true);
    const compose = await readFile(path.join(project, "docker-compose.yml"), "utf8");
    const declared = (name: string) => new RegExp(`^  ${name}:\\s*$`, "m").test(compose);
    for (const service of specComposeServices(capabilities)) expect(declared(service), service).toBe(true);
    for (const spec of specsFor(capabilities, "compose")) {
      for (const service of Object.keys(spec.composeOverrides ?? {})) expect(declared(service), `override ${service}`).toBe(true);
    }
    // The schema the compliance-audit log probe validates against, beside the backend.
    await expect(readFile(path.join(project, "ops/compliance/audit-event.schema.json"), "utf8")).resolves.toContain("audit.http_mutation");
  });

  it("hold their file assertions on the all-capability projects, for every stack and cloud", async () => {
    for (const [key, project] of Object.entries(projects)) {
      if (key === "express") continue; // No Kubernetes or Terraform there.
      const cloud = key.split(":")[1];
      for (const spec of specs) {
        for (const probe of spec.probes.filter((item) => item.kind === "file" && (!item.clouds || item.clouds.includes(cloud!)))) {
          const expanded = expandDeep(probe, { stack: "gin", nonce: "n", project: { name: path.basename(project), root: project }, services: {}, saved: {}, values: spec.values });
          await expect(fileOutcome(expanded, { root: project, cloud }), `${spec.capability} ${probe.id} (${key})`).resolves.toBeDefined();
        }
      }
    }
  });

  it("fail a file assertion with what is missing", async () => {
    const project = projects["go-gin:aws"]!;
    await expect(fileOutcome({ id: "x", title: "x", kind: "file", file: "k8s/base/hpa.yaml", contains: ["minReplicas: 30"] }, { root: project })).rejects.toThrow('k8s/base/hpa.yaml does not contain "minReplicas: 30"');
    await expect(fileOutcome({ id: "x", title: "x", kind: "file", file: "nope.txt" }, { root: project })).rejects.toThrow("nope.txt does not exist");
    await expect(fileOutcome({ id: "x", title: "x", kind: "file", file: "infra/terraform/edge.tf", byCloud: { gcp: { contains: [] } } }, { root: project, cloud: "aws" })).rejects.toThrow('no assertions for cloud "aws"');
  });

  it("name Compose services and targets the generated Compose files define", async () => {
    const targets = COMPOSE_TARGETS.filter((target: { profile?: string }) => target.profile === "operations");
    expect(targets.map((target: { id: string }) => target.id)).toEqual(["compose-pro-go-operations", "compose-pro-django-operations"]);
    for (const target of targets) {
      const config = projectConfig(target, pro);
      const capabilities = config.pro.resolvedCapabilities;
      const project = await generateProject(validateConfig(config), { cwd: path.join(root, target.id) });
      const compose = await readFile(path.join(project, "docker-compose.yml"), "utf8");
      const declared = (name: string) => new RegExp(`^  ${name}:\\s*$`, "m").test(compose);
      for (const service of specComposeServices(capabilities)) expect(declared(service), `${target.id} ${service}`).toBe(true);
      for (const reference of specComposeTargets(capabilities)) expect(declared(reference.split(":")[0]), `${target.id} ${reference}`).toBe(true);
      for (const spec of specsFor(capabilities, "compose")) {
        for (const service of Object.keys(spec.composeOverrides ?? {})) expect(declared(service), `${target.id} override ${service}`).toBe(true);
        for (const probe of spec.probes.filter((item) => item.kind === "compose-run" || item.kind === "service-log")) {
          expect(declared(probe.service!), `${target.id} ${spec.capability} ${probe.id}`).toBe(true);
        }
      }
    }
  });

  it("change a Compose file only as the compose specs say: overrides and published ports for the services probes call", () => {
    const compose = {
      services: {
        api: { image: "api", ports: [{ target: 8080, published: "8080" }] },
        "otel-collector": { image: "otel", command: ["--config=/c.yaml"] },
        logstash: { image: "logstash", environment: { A: "1" } },
        "logs-elasticsearch": { image: "es" },
        nginx: { image: "nginx", ports: [{ target: 80, published: "80" }] },
      },
    };
    const changed = composeForSpecs(compose, ["opentelemetry", "elk", "nginx"]);
    expect(changed.services["otel-collector"].command).toEqual(["--config=/etc/otelcol-contrib/config.yaml", "--set=exporters::debug::verbosity=detailed"]);
    expect(changed.services.logstash.environment).toEqual({ A: "1", LS_JAVA_OPTS: "-Xms256m -Xmx512m" });
    expect(changed.services["logs-elasticsearch"].ports).toEqual([{ target: 9200, host_ip: "127.0.0.1" }]);
    // nginx already publishes 80; nothing is added.
    expect(changed.services.nginx.ports).toEqual([{ target: 80, published: "80" }]);
    expect(compose.services["logs-elasticsearch"]).toEqual({ image: "es" });
  });

  it("plan the harness services and processes from the specs", () => {
    expect(specServices([])).toEqual(["postgres"]);
    expect(specServices(["email-tasks", "sentry", "nginx"])).toEqual(["postgres", "redis", "smtp", "sentry"]);
    expect(specProcesses(["scheduled-jobs"])).toEqual(["worker", "scheduler"]);
    expect(specProcesses(["jwt-auth"])).toEqual([]);
  });

  it("report, per stack, whether this build generates the capability or why it is pending", () => {
    for (const capability of ["jwt-auth", "social-auth", "fine-grained-auth", "redis-cache"]) {
      expect(availability(capability, "express", transition), capability).toEqual({ status: "available" });
    }
    const pending = transition.PENDING.find((entry: { module: string; on?: string[] }) => entry.module.startsWith("capability.") && entry.on?.includes("express"))!.module;
    expect(availability(pending.slice("capability.".length), "express", transition)).toEqual({
      status: "pending",
      reason: expect.stringContaining(`${pending} (on express) is not available yet in this build`),
    });
    // Kubernetes, Terraform and the capabilities realised in them come from the
    // language-neutral infrastructure templates, which serve Express too.
    const infrastructure = [
      "kubernetes", "terraform", "autoscaling", "high-availability", "cloud-secrets",
      "edge-protection", "database-resilience", "disaster-recovery",
    ];
    // These have an Express overlay in their own folders.
    const observability = ["sentry", "prometheus", "opentelemetry", "elk", "compliance-audit"];
    for (const capability of [...infrastructure, ...INTEGRATIONS, ...observability]) {
      expect(availability(capability, "express", transition), capability).toEqual({ status: "available" });
    }
    for (const stack of ["django", "gin"]) {
      for (const capability of CAPABILITIES) expect(availability(capability, stack, transition), `${capability} on ${stack}`).toEqual({ status: "available" });
    }
    // Brought to Express in phase 2.
    const jobs = ["background-jobs", "scheduled-jobs", "email-tasks", "seed-data"];
    for (const capability of jobs) expect(availability(capability, "express", transition), capability).toEqual({ status: "available" });
    for (const capability of CAPABILITIES.filter((item) => !["jwt-auth", "social-auth", "fine-grained-auth", "redis-cache", ...infrastructure, ...jobs, ...INTEGRATIONS, ...observability].includes(item))) {
      expect(availability(capability, "express", transition).status, capability).toBe("pending");
    }
  });

  it("read structured lines from a log that mixes text and JSON", async () => {
    const file = path.join(root, "api.log");
    await writeFile(file, 'starting\n{"msg":"http request","path":"/x"}\n[2026-12-22 10:00:00] {"event_type":"audit.http_mutation"}\nnot json {\n');
    expect(await logLines(file)).toEqual([{ msg: "http request", path: "/x" }, { event_type: "audit.http_mutation" }]);
    expect(await logLines(path.join(root, "missing.log"))).toEqual([]);
  });
});
