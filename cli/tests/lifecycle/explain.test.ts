import path from "node:path";
import Ajv from "ajv";
import { afterEach, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { runLifecycleCommand } from "../../src/lifecycle/cli";
import { ExplainPathError, formatExplainReport, runExplain } from "../../src/lifecycle/explain";
import { buildExplainSchema } from "../../src/lifecycle/schemas";
import { NoArchitectureRecordError } from "../../src/lifecycle/sync";
import { cleanupScratch, generate, proConfig, VERSION, generateWithoutArchitectureRecord } from "./helpers";

afterEach(cleanupScratch);

const validateExplain = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true }).compile(buildExplainSchema());

const express = (shape: "backend" | "fullstack" = "backend") => validateConfig({
  schemaVersion: 4,
  name: "api",
  shape,
  packageManager: "npm",
  backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
  ...(shape === "fullstack" ? { frontend: { framework: "vite", language: "typescript", deployment: [] } } : {}),
});

async function cli(args: string[], cwd: string) {
  const output: string[] = [];
  let code: number | undefined;
  let error: unknown;
  try {
    code = await runLifecycleCommand("explain", args, { write: (text) => output.push(text), cwd, praxisVersion: VERSION });
  } catch (caught) {
    error = caught;
  }
  return { code, error, text: output.join("\n") };
}

describe("praxiflow explain", () => {
  it("reports the modules layer and the internal rule for a module's repository.ts (acceptance)", async () => {
    const project = await generate(express());
    const report = await runExplain("src/modules/x/repository.ts", { cwd: project });
    expect(validateExplain(report), JSON.stringify(validateExplain.errors)).toBe(true);
    expect(report.layer?.id).toBe("modules");
    expect(report.exists).toBe("missing");
    expect(report.feature).toEqual({ name: "x", folder: "src/modules/x", publicEntry: "index.ts", isPublic: false });
    expect(report.rules).toContain("Only x's index.ts may be imported by other features; this file is internal to x.");
    expect(report.rules.join("\n")).toContain("Data access (src/platform/database.ts, src/generated/**, @prisma/client) belongs here.");
    expect(report.mayImport).toEqual(["modules", "config", "platform", "http", "modules:public"]);
    expect(report.importedBy[0]).toBe("modules (its own feature only)");
    expect(report.generator).toBe(`npx praxiflow@${VERSION} add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]`);
    expect(report.docs).toEqual(["src/modules/README.md", "ARCHITECTURE.md#layer-modules", "AGENTS.md"]);
  });

  it("prints the same explanation for people, and as JSON", async () => {
    const project = await generate(express());
    const human = await cli(["src/modules/x/repository.ts"], project);
    expect(human.code).toBe(0);
    expect(human.text.split("\n")[0]).toBe("src/modules/x/repository.ts (does not exist yet)");
    expect(human.text).toContain("  Layer        modules");
    expect(human.text).toContain("  Feature      x (src/modules/x/), internal (public entry: index.ts)");
    expect(human.text).toContain("  - Only x's index.ts may be imported by other features; this file is internal");
    expect(human.text).toContain("Read:\n  src/modules/README.md");
    const json = await cli(["src/modules/x/repository.ts", "--json"], project);
    expect(JSON.parse(json.text)).toEqual(await runExplain("src/modules/x/repository.ts", { cwd: project }));
  });

  it("takes a relative path from the current folder, and finds the project from the path", async () => {
    const project = await generate(express());
    const fromHttp = await runExplain("errors.ts", { cwd: path.join(project, "src/http") });
    expect(fromHttp.path).toBe("src/http/errors.ts");
    expect(fromHttp.layer?.id).toBe("http");
    expect(fromHttp.exists).toBe("file");
    // From outside the project, the path's own folder locates it.
    const outside = await cli([path.join(project, "src/platform"), "--json"], path.dirname(project));
    expect(JSON.parse(outside.text)).toMatchObject({ path: "src/platform", exists: "folder", layer: { id: "platform" } });
  });

  it("explains the backend of a full-stack project and says the frontend is not described", async () => {
    const project = await generate(express("fullstack"));
    expect((await runExplain("backend/src/config/index.ts", { cwd: project })).layer?.id).toBe("config");
    const frontend = await runExplain("frontend/src/App.tsx", { cwd: project });
    expect(frontend.layer).toBeNull();
    expect(frontend.rules[0]).toContain("in the frontend");
    expect(formatExplainReport(frontend)).toContain("  Layer        none");
  });

  it("refuses a path outside the project and a project without a record, with exit code 2", async () => {
    const project = await generate(express());
    await expect(runExplain("../elsewhere.ts", { cwd: project })).rejects.toBeInstanceOf(ExplainPathError);
    const outside = await cli(["../elsewhere.ts", "--json", "--project", project], project);
    expect(JSON.parse(outside.text)).toMatchObject({ ok: false, error: { code: "usage" } });
    expect((outside.error as { exitCode: number }).exitCode).toBe(2);

    const django = await generateWithoutArchitectureRecord(proConfig("python-django", []));
    await expect(runExplain("core", { cwd: django })).rejects.toBeInstanceOf(NoArchitectureRecordError);
    const missing = await cli(["core", "--json"], django);
    expect(JSON.parse(missing.text)).toMatchObject({ ok: false, error: { code: "no_architecture_record" } });
    expect((missing.error as { exitCode: number }).exitCode).toBe(2);
    await expect(runLifecycleCommand("explain", [], { write: () => undefined, cwd: project })).rejects.toThrow(/Usage: praxiflow explain <path>/);
  });
});
