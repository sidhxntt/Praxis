import { mkdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { exitCodeFor, EXIT_CODES } from "../../src/cli/exitCodes";
import { backendOf, describeStack, loadVerifyProject, shapeOf } from "../../src/verify/project";
import { expressConfig, fakeProject, removeTemporaryRoots } from "./helpers";

afterEach(removeTemporaryRoots);

describe("verify's project reader", () => {
  it.each([
    ["a 1.x Express backend", expressConfig, { architecture: "server", stack: "express" }],
    ["a 1.x full-stack project", { projectType: "fullstack", backend: { framework: "express" } }, { architecture: "server", stack: "express" }],
    ["a Pro Django API", { projectType: "pro-backend", pro: { stack: "python-django" } }, { architecture: "server", stack: "django" }],
    ["a Pro Gin API", { projectType: "pro-backend", pro: { stack: "go-gin" } }, { architecture: "server", stack: "gin" }],
    ["a v4 server project", { schemaVersion: 4, shape: "backend", backend: { architecture: "server", stack: "gin" } }, { architecture: "server", stack: "gin" }],
    ["a v4 Convex project", { schemaVersion: 4, shape: "backend", backend: { architecture: "serverless", platform: "convex" } }, { architecture: "serverless", platform: "convex" }],
    ["a v4 Supabase project", { schemaVersion: 4, shape: "fullstack", backend: { architecture: "serverless", platform: "supabase" } }, { architecture: "serverless", platform: "supabase" }],
  ])("reads the backend of %s", (_label, config, backend) => {
    expect(backendOf(config as Record<string, unknown>)).toEqual(backend);
  });

  it("reads the shape of every schema version", () => {
    expect(shapeOf({ projectType: "pro-backend" })).toBe("backend");
    expect(shapeOf({ projectType: "frontend" })).toBe("frontend");
    expect(shapeOf({ shape: "fullstack" })).toBe("fullstack");
  });

  it("finds the project from a subfolder and reads its record and scripts", () => {
    const root = fakeProject({
      record: { architectureVersion: 1, stack: "express", commands: { lint: "npm run lint", empty: " " }, runtime: { port: 3000 } },
    });
    mkdirSync(path.join(root, "src", "modules"), { recursive: true });
    const project = loadVerifyProject(path.join(root, "src", "modules"));
    expect(project.root).toBe(root);
    expect(project.name).toBe("shop");
    expect(project.praxisVersion).toBe("1.4.6");
    expect(project.backend).toEqual({ architecture: "server", stack: "express" });
    expect(project.backendDir).toBe(root);
    expect(project.scripts).toEqual({ lint: "eslint .", test: "vitest run" });
    expect(project.record?.commands).toEqual({ lint: "npm run lint" });
    expect(project.record?.runtime).toEqual({ port: 3000 });
    expect(describeStack(project)).toBe("Express");
  });

  it("uses backend/ for a full-stack server project", () => {
    const root = fakeProject({
      config: { ...expressConfig, projectType: "fullstack", frontend: { framework: "next" } },
      files: { "backend/package.json": "{}" },
    });
    expect(loadVerifyProject(root).backendDir).toBe(path.join(root, "backend"));
  });

  it("reports an unreadable record instead of failing to load", () => {
    const root = fakeProject({ record: "{ not json" });
    const project = loadVerifyProject(root);
    expect(project.record).toBeUndefined();
    expect(project.recordError).toMatch(/JSON/);
  });

  it("is a usage error (exit code 2) outside a project or with a broken config", () => {
    const root = fakeProject();
    const outside = path.dirname(root);
    let error: unknown;
    try {
      loadVerifyProject(path.join(outside, "definitely-not-a-project-folder"));
    } catch (caught) {
      error = caught;
    }
    // The temporary folder's parents have no praxis.config.json.
    expect((error as Error).message).toMatch(/is not a Praxis project: there is no praxis\.config\.json/);
    expect(exitCodeFor(error)).toBe(EXIT_CODES.usage);

    const broken = fakeProject({ config: [] as unknown as Record<string, unknown> });
    expect(() => loadVerifyProject(broken)).toThrow(/must contain a JSON object/);
  });
});
