import { describe, expect, it } from "vitest";
import {
  describeNameProblems,
  nameTargetsFor,
  projectNameProblems,
  suggestProjectName,
} from "../../src/config/name";
import { quickConfig, validateConfig } from "../../src/config/schema";
import { resolveProCapabilities } from "../../src/config/pro";
import { nearestValue, unsupportedUiStyle } from "../../src/config/suggest";
import { UI_STYLE_IDS } from "../../src/ui/catalog";

function pro(name: string, requested: string[], cloud?: string) {
  return {
    schemaVersion: 3,
    name,
    projectType: "pro-backend",
    pro: {
      stack: "go-gin",
      requestedCapabilities: requested,
      resolvedCapabilities: resolveProCapabilities(requested as never),
      ...(cloud ? { cloud } : {}),
    },
  };
}

describe("project name targets", () => {
  it("enforces only the targets the configuration writes", () => {
    expect(nameTargetsFor({ projectType: "frontend" })).toEqual(["directory", "npm"]);
    expect(nameTargetsFor({ projectType: "pro-backend", pro: { stack: "go-gin", resolvedCapabilities: [] } }))
      .toEqual(["directory", "compose"]);
    expect(nameTargetsFor({
      projectType: "pro-backend",
      pro: { stack: "python-django", resolvedCapabilities: ["kubernetes", "terraform"] },
    })).toEqual(["directory", "compose", "python", "kubernetes", "terraform"]);
  });

  it.each([
    ["My_App.v2", "npm", "it must be lowercase"],
    ["my.app", "compose", "no dots"],
    ["my_app", "kubernetes", "starting with a letter"],
    ["1app", "terraform", "starting with a letter"],
    ["app-", "python", "start and end with a letter or digit"],
    ["a".repeat(41), "kubernetes", "at most 40 characters"],
  ])("rejects %s for %s", (name, target, reason) => {
    const problems = projectNameProblems(name, [target as never]);
    expect(problems).toHaveLength(1);
    expect(problems[0].reason).toContain(reason);
  });

  it("keeps the permissive rules where a target allows them", () => {
    expect(projectNameProblems("my_app.v2", ["directory", "npm"])).toEqual([]);
    expect(projectNameProblems("my_app", ["directory", "compose"])).toEqual([]);
  });

  it.each([
    ["My_App.v2", "my-app-v2"],
    ["  Hello World!  ", "hello-world"],
    ["2024 launch", "app-2024-launch"],
    ["___", "my-app"],
    ["x".repeat(60), "x".repeat(40)],
  ])("suggests a slug valid everywhere for %j", (name, slug) => {
    expect(suggestProjectName(name)).toBe(slug);
    expect(describeNameProblems(slug, ["directory", "npm", "compose", "python", "kubernetes", "terraform"]))
      .toBeUndefined();
  });

  it("validates Flow names as npm package names", () => {
    expect(() => validateConfig(quickConfig("My_App.v2"))).toThrow(
      'project name "My_App.v2" cannot be used (the npm package name: it must be lowercase). Try "my-app-v2".',
    );
    expect(() => validateConfig(quickConfig("my_app.v2"))).not.toThrow();
  });

  it("validates Pro names against Compose, Kubernetes and Terraform when selected", () => {
    expect(() => validateConfig(pro("my.app", []))).toThrow("Docker Compose project name");
    expect(() => validateConfig(pro("my_app", []))).not.toThrow();
    expect(() => validateConfig(pro("my_app", ["kubernetes"]))).toThrow(
      /Kubernetes namespace[\s\S]*Try "my-app"/,
    );
    expect(() => validateConfig(pro("my-app", ["terraform"], "aws"))).not.toThrow();
  });
});

describe("unsupported value messages", () => {
  it("names the nearest valid value and lists the options", () => {
    const config = quickConfig("acme");
    config.backend!.database = "mongodb" as never;
    expect(() => validateConfig(config)).toThrow(
      'backend database is unsupported: "mongodb". Did you mean "mongo"? Valid values: postgres, mongo, none',
    );
    config.backend!.database = "postgres";
    config.packageManager = "pnpn" as never;
    expect(() => validateConfig(config)).toThrow('Did you mean "pnpm"?');
  });

  it("answers an earlier landing-page style with every template there is, and no guess", () => {
    const message = unsupportedUiStyle("apple", UI_STYLE_IDS).message;
    expect(message).toBe(`frontend UI style is unsupported: "apple". Praxis 2.0 replaced every earlier landing-page style. Valid values: ${UI_STYLE_IDS.join(", ")}`);
    expect(unsupportedUiStyle("omny", UI_STYLE_IDS)).toMatchObject({ suggestion: "omni" });
    expect(unsupportedUiStyle("omega", UI_STYLE_IDS).suggestion).toBeUndefined();
  });

  it("accepts schemaVersion 3 records and rejects versions from a newer Praxis", () => {
    const { installDependencies: _i, initializeGit: _g, ...intent } = quickConfig("acme");
    expect(() => validateConfig({ ...intent, schemaVersion: 3, praxisVersion: "1.4.2" })).not.toThrow();
    expect(() => validateConfig({ ...intent, schemaVersion: 5 })).toThrow("written by a newer Praxis");
    // schemaVersion 4 describes the project with "shape", not "projectType".
    expect(() => validateConfig({ ...intent, schemaVersion: 4 })).toThrow('schemaVersion 4 describes the project with "shape"');
    expect(() => validateConfig({ ...intent, schemaVersion: 3, praxisVersion: "latest" }))
      .toThrow("praxisVersion must be a version string");
  });
});
