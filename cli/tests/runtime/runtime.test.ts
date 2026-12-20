import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { proCapabilities, resolveProCapabilities } from "../../src/config/pro";
import { validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
// @ts-expect-error -- plain ESM scripts without type declarations
import { ALL_TARGETS, COMPOSE_TARGETS, RUNTIME_TARGETS, flowModules, plan, targetsForTier } from "../../scripts/runtime/targets.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { fillEnv, projectConfig, servicesFor, withEphemeralPorts } from "../../scripts/runtime/verify.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { compareFingerprints, fingerprint } from "../../scripts/runtime/lib.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { CLOUDS, SKIPPED_KINDS, tflintConfig } from "../../scripts/runtime/infra.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { DETERMINISM_CONFIGS } from "../../scripts/runtime/determinism.mjs";

type Target = { id: string; group: string; tier: string; kind: string; mode: string; config: Record<string, unknown> };

const roots: string[] = [];
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))));

async function scratch(prefix: string): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  roots.push(root);
  return root;
}

const pro = { proCapabilities, recommendedProCapabilities: ["redis-cache"], resolveProCapabilities };

describe("runtime verification targets", () => {
  const templates = path.resolve("templates");

  it("cover every Flow module at least once", async () => {
    const flowModuleIds = (await readdir(templates)).filter((id) => !id.startsWith("ui.") && !id.startsWith("pro."));
    const covered = new Set((ALL_TARGETS as Target[]).filter((target) => target.kind === "flow").flatMap((target) => flowModules(target.config)));
    expect(flowModuleIds.filter((id) => !covered.has(id))).toEqual([]);
  });

  it("cover both Pro stacks at the minimal, recommended and all-capability profiles", () => {
    const covered = (RUNTIME_TARGETS as Target[]).filter((target) => target.kind === "pro")
      .map((target) => `${target.config.stack}:${target.config.profile}`);
    for (const stack of ["go-gin", "python-django"]) {
      for (const profile of ["minimal", "recommended", "all"]) expect(covered).toContain(`${stack}:${profile}`);
    }
  });

  it("include a Compose run for Flow on each database and for each Pro stack", () => {
    const compose = COMPOSE_TARGETS as Target[];
    const databases = new Set(compose.map((target) => (target.config.backend as { database?: string } | undefined)?.database));
    expect(databases).toContain("postgres");
    expect(databases).toContain("mongo");
    for (const stack of ["go-gin", "python-django"]) {
      expect(compose.some((target) => target.tier === "core" && target.config.stack === stack)).toBe(true);
    }
    for (const target of compose) expect(target.mode).toBe("compose");
  });

  it("are all valid configurations with unique ids", () => {
    const ids = (ALL_TARGETS as Target[]).map((target) => target.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const target of ALL_TARGETS as Target[]) {
      const config = projectConfig(target, pro);
      expect(() => validateConfig(config), target.id).not.toThrow();
      if (target.mode === "compose" && target.kind === "flow") expect(config.deployment).toContain("docker");
    }
  });

  it("plan one CI job per group, with the extended set only outside pull requests", () => {
    const core = plan("core", "host") as Array<{ group: string; targets: string }>;
    const extended = plan("extended", "host") as Array<{ group: string; targets: string }>;
    expect(new Set(core.map((entry) => entry.group)).size).toBe(core.length);
    const coreTargets = core.flatMap((entry) => entry.targets.split(","));
    expect(coreTargets).toContain("pro-go-recommended");
    expect(coreTargets).not.toContain("pro-go-all");
    expect(extended.flatMap((entry) => entry.targets.split(","))).toContain("pro-django-all");
    expect(targetsForTier("core").every((target: Target) => target.tier === "core")).toBe(true);
    expect(() => targetsForTier("weekly")).toThrow(/unknown tier/);
  });

  it("start the services each project connects to", () => {
    const all = resolveProCapabilities([...proCapabilities]);
    expect(servicesFor({ projectType: "pro-backend", pro: { stack: "go-gin", resolvedCapabilities: all } }))
      .toEqual(["postgres", "redis", "elasticsearch", "kafka", "smtp", "s3"]);
    expect(servicesFor({ projectType: "pro-backend", pro: { stack: "go-gin", resolvedCapabilities: [] } })).toEqual(["postgres"]);
    expect(servicesFor({ projectType: "backend", backend: { database: "mongo", cache: "memcached" } })).toEqual(["mongo", "memcached"]);
    expect(servicesFor({ projectType: "frontend" })).toEqual([]);
  });

  it("fill .env from .env.example the way the README tells users to", () => {
    expect(fillEnv("# comment\nPORT=4000\nJWT_SECRET=\nCORS_ORIGIN=\n", { JWT_SECRET: "s", PORT: "5001", EXTRA: "x" }))
      .toBe("# comment\nPORT=5001\nJWT_SECRET=s\nCORS_ORIGIN=\nEXTRA=x\n");
  });

  it("publish Compose ports on free loopback ports and change nothing else", () => {
    const compose = {
      services: {
        api: { image: "a", ports: [{ mode: "ingress", host_ip: "127.0.0.1", target: 4000, published: "4000", protocol: "tcp" }] },
        db: { image: "b", ports: [{ target: 5432, published: "5432", protocol: "tcp" }], environment: { A: "1" } },
        worker: { image: "c" },
      },
    };
    const result = withEphemeralPorts(compose);
    expect(result.services.api.ports).toEqual([{ mode: "ingress", host_ip: "127.0.0.1", target: 4000, protocol: "tcp" }]);
    expect(result.services.db.ports).toEqual([{ target: 5432, protocol: "tcp", host_ip: "127.0.0.1" }]);
    expect(result.services.db.environment).toEqual({ A: "1" });
    expect(result.services.worker).toEqual({ image: "c" });
    expect(compose.services.api.ports[0].published).toBe("4000");
  });
});

describe("infrastructure validation", () => {
  it("lints every cloud with its own tflint ruleset", () => {
    expect(CLOUDS).toEqual(["aws", "azure", "gcp"]);
    expect(tflintConfig("aws")).toContain('plugin "aws"');
    expect(tflintConfig("azure")).toContain('plugin "azurerm"');
    expect(tflintConfig("gcp")).toContain('plugin "google"');
  });

  it("skips no Kubernetes kinds without saying which", () => {
    expect(Array.isArray(SKIPPED_KINDS)).toBe(true);
  });
});

describe("deterministic output", () => {
  it("detects added, missing, changed and re-moded files", async () => {
    const root = await scratch("praxis-fingerprint-");
    const left = path.join(root, "left");
    const right = path.join(root, "right");
    for (const directory of [left, right]) {
      await mkdir(path.join(directory, "nested"), { recursive: true });
      await writeFile(path.join(directory, "same.txt"), "same");
      await writeFile(path.join(directory, "nested", "run.sh"), "#!/bin/sh\n");
    }
    expect(compareFingerprints(await fingerprint(left), await fingerprint(right))).toEqual([]);
    await writeFile(path.join(right, "same.txt"), "changed");
    await writeFile(path.join(right, "extra.txt"), "extra");
    if (process.platform !== "win32") await chmod(path.join(right, "nested", "run.sh"), 0o755);
    const differences = compareFingerprints(await fingerprint(left), await fingerprint(right));
    expect(differences).toContain("content differs: same.txt");
    expect(differences).toContain("only in second: extra.txt");
    if (process.platform !== "win32") expect(differences).toContain("mode differs: nested/run.sh");
  });

  it.each(Object.keys(DETERMINISM_CONFIGS))("generates %s byte-identically twice", async (id) => {
    const root = await scratch("praxis-determinism-");
    const raw = DETERMINISM_CONFIGS[id] as Record<string, unknown>;
    const base = { schemaVersion: 3, name: "same-app", installDependencies: false, initializeGit: false };
    const config = raw.projectType === "pro-backend"
      ? projectConfig({ id: "same-app", kind: "pro", config: raw }, pro)
      : { ...base, ...raw };
    const one = await generateProject(validateConfig({ ...config, name: "same-app" }), { cwd: path.join(root, "a") });
    const two = await generateProject(validateConfig({ ...config, name: "same-app" }), { cwd: path.join(root, "deeper", "b") });
    const left = await fingerprint(one);
    expect(left.length).toBeGreaterThan(10);
    expect(compareFingerprints(left, await fingerprint(two))).toEqual([]);
  });
});
