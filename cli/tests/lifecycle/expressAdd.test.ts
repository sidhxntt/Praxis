import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addModule } from "../../src/lifecycle/add";
import { runDoctor } from "../../src/lifecycle/doctor";
import { addableModules, addModuleToConfig } from "../../src/lifecycle/modules";
import { parseYaml } from "../../src/lifecycle/client/yaml";
import { cleanupScratch, decisionRecords, flowConfig, generate, VERSION, withoutDecisionHistory } from "./helpers";

/*
 * praxiflow add <capability> on an Express project (spec 7.1, 10.6): the
 * capability, authentication option or infrastructure goes into the version 4
 * record as at create time, the composer brings every file forward (wiring at
 * the anchors of edited files, Compose and Kubernetes services, the
 * architecture record and agent files), and a decision record is appended.
 * addMatrix.test.ts checks add against create for every module.
 */

afterEach(cleanupScratch);

const options = { praxisVersion: VERSION, install: false };
const jwt = () => flowConfig({ backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" } });
const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

type Compose = { services: Record<string, { command?: unknown; depends_on?: Record<string, unknown> }> };

describe("praxiflow add <capability> on Express", { timeout: 120_000 }, () => {
  it("lists every capability, the auth options and the infrastructure, with their 2.0 IDs", () => {
    const modules = addableModules(jwt());
    for (const id of ["capability.background-jobs", "capability.sentry", "capability.prometheus", "capability.object-storage", "auth.social", "auth.fine-grained", "infra.kubernetes", "infra.terraform.aws"]) {
      expect(modules, id).toContain(id);
    }
    // The 1.x Pro IDs and the bare capability IDs name the same modules.
    for (const alias of ["pro.capability.sentry", "sentry", "capability.sentry"]) {
      expect(addModuleToConfig(jwt(), alias).module, alias).toBe("capability.sentry");
    }
    expect(addModuleToConfig(jwt(), "kubernetes").module).toBe("infra.kubernetes");
    expect(addModuleToConfig(jwt(), "pro.terraform.gcp").module).toBe("infra.terraform.gcp");
    expect(addModuleToConfig(jwt(), "capability.redis-cache").module).toBe("cache.redis");
    expect(addModuleToConfig(jwt(), "capability.jwt-auth").alreadyPresent).toMatch(/already part of this project/);
  });

  it.each(["redis-cache", "background-jobs", "sentry", "object-storage", "prometheus"])(
    "%s: matches create, doctor is exact, and 0001 stays as generated beside a new decision record",
    async (capability) => {
      const project = await generate(jwt());
      const generated = await decisionRecords(project);
      const result = await addModule(capability, { ...options, cwd: project });
      expect(result.status).toBe("added");
      const target = addModuleToConfig(jwt(), capability).config;
      const expected = await generate(target);
      expect(await withoutDecisionHistory(project)).toEqual(await withoutDecisionHistory(expected));

      const records = await decisionRecords(project);
      const module = capability === "redis-cache" ? "cache.redis" : `capability.${capability}`;
      const file = `0002-add-${module.replace(".", "-")}.md`;
      expect(Object.keys(records)).toEqual(["0001-architecture.md", file]);
      expect(records["0001-architecture.md"]).toBe(generated["0001-architecture.md"]);
      expect(records[file]).toContain(`# 0002. Add ${module}`);
      expect(records[file]).toMatch(new RegExp(`Capabilities gained: .*\`${capability}\``));
      expect(records[file]).toContain(`\`praxiflow add ${module}\``);

      const record = JSON.parse(await read(project, "praxis.architecture.json")) as { capabilities: string[] };
      expect(record.capabilities).toContain(capability);
      expect(await read(project, "AGENTS.md")).toBe(await read(expected, "AGENTS.md"));
      const report = await runDoctor({ cwd: project, praxisVersion: VERSION, strict: true });
      expect(report.findings.filter((item) => item.severity !== "info")).toEqual([]);
    },
  );

  it("numbers later records after the last one, and reports implied capabilities as present", async () => {
    const project = await generate(jwt());
    await addModule("capability.email-tasks", { ...options, cwd: project });
    await expect(addModule("capability.background-jobs", { ...options, cwd: project }))
      .resolves.toMatchObject({ status: "already-present", notes: [expect.stringContaining("another capability implies it")] });
    await addModule("prometheus", { ...options, cwd: project });
    const records = await decisionRecords(project);
    expect(Object.keys(records)).toEqual(["0001-architecture.md", "0002-add-capability-email-tasks.md", "0003-add-capability-prometheus.md"]);
    // email-tasks brings background-jobs and redis-cache with it.
    expect(records["0002-add-capability-email-tasks.md"]).toContain("Capabilities gained: `redis-cache`, `background-jobs`, `email-tasks`");
    expect(records["0002-add-capability-email-tasks.md"]).toMatch(/New environment variables: .*`SMTP_HOST`.*\(`\.env\.example`\)/);
    const config = JSON.parse(await read(project, "praxis.config.json"));
    expect(config.backend.capabilities.requested).toEqual(["email-tasks", "prometheus"]);
    expect((await runDoctor({ cwd: project, praxisVersion: VERSION, strict: true })).ok).toBe(true);
  });

  it("wires background-jobs into an edited composition root at its anchors, and adds the worker to Compose", async () => {
    const project = await generate(jwt());
    const server = path.join(project, "src/server.ts");
    await writeFile(server, (await readFile(server, "utf8")).replace("  // @praxis:middleware\n", "  // @praxis:middleware\n  // my own middleware goes here\n"));
    const result = await addModule("background-jobs", { ...options, cwd: project });
    expect(result.changes).toContainEqual({ path: "src/server.ts", action: "update", method: "anchors" });
    expect(result.changes).toContainEqual({ path: "src/jobs/worker.ts", action: "create", method: "foundation" });
    const after = await read(project, "src/server.ts");
    expect(after).toContain("// my own middleware goes here");
    expect(after.match(/@praxis:platform/g)).toHaveLength(1);
    const compose = parseYaml(await read(project, "docker-compose.yml")) as Compose;
    expect(Object.keys(compose.services)).toEqual(expect.arrayContaining(["api", "worker", "redis", "postgres"]));
    const report = await runDoctor({ cwd: project, praxisVersion: VERSION, strict: true });
    expect(report.ok).toBe(true);
    expect(report.findings.find((item) => item.code === "files-edited")?.details?.map((item) => item.file)).toEqual(["src/server.ts"]);
  });

  it("adds Kubernetes and a Terraform cloud as infrastructure, and refuses what create would refuse", async () => {
    const project = await generate(jwt());
    await addModule("infra.kubernetes", { ...options, cwd: project });
    await addModule("capability.disaster-recovery", { ...options, cwd: project, cloud: "aws" });
    const config = JSON.parse(await read(project, "praxis.config.json"));
    expect(config.backend.infrastructure).toEqual({ kubernetes: true, terraform: "aws" });
    expect(config.backend.capabilities.resolved).toEqual(expect.arrayContaining(["kubernetes", "terraform", "disaster-recovery"]));
    await expect(addModule("infra.terraform.gcp", { ...options, cwd: project })).rejects.toThrow(/targets aws; it cannot also target gcp/);
    await expect(addModule("infra.terraform", { ...options, cwd: project })).rejects.toThrow(/Terraform needs a cloud/);
    await expect(addModule("capability.no-such-thing", { ...options, cwd: project })).rejects.toThrow(/not available|Unknown module/);
  });

  it("adds a capability to a full-stack project's backend", async () => {
    const base = flowConfig({
      projectType: "fullstack",
      frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" },
      packageManager: "pnpm",
    });
    const project = await generate(base);
    await addModule("scheduled-jobs", { ...options, cwd: project });
    expect(await read(project, "backend/src/jobs/scheduler.ts")).toContain("@praxis:schedules");
    expect(await read(project, "backend/README.md")).toContain("`pnpm run scheduler`");
    const expected = await generate(addModuleToConfig(base, "scheduled-jobs").config);
    expect(await withoutDecisionHistory(project)).toEqual(await withoutDecisionHistory(expected));
  });
});
