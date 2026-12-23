import { describe, expect, it } from "vitest";
import {
  buildArchitectureRecord,
  convexEslintConfig,
  dependencyCruiserConfig,
  enforcementFiles,
  goArchLintConfig,
  importLinterConfig,
  renderConvexEslintConfig,
  renderDependencyCruiserConfig,
  renderGoArchLintConfig,
  renderImportLinterConfig,
  supabaseChecks,
} from "../../src/foundation";
import { globsMayOverlap } from "../../src/foundation/enforcement";
import { INPUTS, KINDS, recordFor } from "./fixtures";

describe("snapshots", () => {
  it("dependency-cruiser (Express)", async () => {
    await expect(renderDependencyCruiserConfig(recordFor("express"))).toMatchFileSnapshot("__snapshots__/express/.dependency-cruiser.cjs");
  });
  it("import-linter (Django)", async () => {
    await expect(renderImportLinterConfig(recordFor("django"))).toMatchFileSnapshot("__snapshots__/django/importlinter.toml");
  });
  it("go-arch-lint (Gin)", async () => {
    await expect(renderGoArchLintConfig(recordFor("gin"))).toMatchFileSnapshot("__snapshots__/gin/.go-arch-lint.yml");
  });
  it("ESLint architecture rules (Convex)", async () => {
    await expect(renderConvexEslintConfig(recordFor("convex"))).toMatchFileSnapshot("__snapshots__/convex/eslint.architecture.mjs");
  });
  it("checks list (Supabase)", async () => {
    await expect(`${JSON.stringify(supabaseChecks(recordFor("supabase")), null, 2)}\n`).toMatchFileSnapshot("__snapshots__/supabase/checks.json");
  });
});

describe("each generator refuses another stack's record", () => {
  it.each([
    ["dependency-cruiser", dependencyCruiserConfig, "express"],
    ["import-linter", importLinterConfig, "django"],
    ["go-arch-lint", goArchLintConfig, "gin"],
    ["Convex ESLint", convexEslintConfig, "convex"],
    ["Supabase checks", supabaseChecks, "supabase"],
  ] as const)("%s", (_name, generate, kind) => {
    for (const other of KINDS) {
      if (other === kind) expect(() => generate(recordFor(other))).not.toThrow();
      else expect(() => generate(recordFor(other))).toThrow(new RegExp(`for ${kind} projects`));
    }
  });
});

describe("dependency-cruiser config", () => {
  const config = dependencyCruiserConfig(recordFor("express"));
  const byName = Object.fromEntries(config.forbidden.map((rule) => [rule.name, rule]));

  it("has one rule per restricted layer plus the module rules", () => {
    expect(config.forbidden.map((rule) => rule.name)).toEqual([
      "praxis-layer-config",
      "praxis-layer-platform",
      "praxis-layer-http",
      "praxis-layer-modules",
      "praxis-layer-jobs",
      "praxis-layer-db",
      "praxis-module-public-entry",
      "praxis-jobs-module-public-entry",
      "praxis-flow-routes",
      "praxis-flow-service",
      "praxis-flow-repository",
      "praxis-data-access",
      "praxis-no-circular",
    ]);
  });

  it("keeps router.ts (composition root) out of the http layer rule", () => {
    const from = new RegExp(byName["praxis-layer-http"].from.path as string);
    const fromNot = new RegExp(byName["praxis-layer-http"].from.pathNot as string);
    expect(from.test("src/http/router.ts") && !fromNot.test("src/http/router.ts")).toBe(false);
    expect(from.test("src/http/errors.ts") && !fromNot.test("src/http/errors.ts")).toBe(true);
  });

  it("exempts tests from the layer rules", () => {
    const fromNot = new RegExp(byName["praxis-layer-modules"].from.pathNot as string);
    expect(fromNot.test("src/modules/orders/orders.test.ts")).toBe(true);
    expect(fromNot.test("src/modules/orders/service.ts")).toBe(false);
  });

  it("treats @prisma/client as a package, and the database adapter and the generated client as files", () => {
    expect(byName["praxis-data-access"].to.path).toBe("^src/platform/database\\.ts$|^src/generated(?:/.*|)$|(?:^|/)node_modules/@prisma/client/");
  });

  it("does not follow the generated Prisma client, which the record excludes from the sources", () => {
    expect(config.options.doNotFollow.path).toBe("(^|/)node_modules/|^src/generated/");
  });

  it("every rule carries a fix", () => {
    for (const rule of config.forbidden) expect(rule.comment).toMatch(/Fix: /);
  });
});

describe("import-linter config", () => {
  const config = importLinterConfig(recordFor("django"));

  it("maps layers to packages and skips test folders and top-level scripts", () => {
    expect(config.root_packages).toEqual(["config", "core", "modules"]);
    const platform = config.contracts.find((contract) => contract.id === "praxis-layer-platform");
    expect(platform).toMatchObject({ source_modules: ["core.platform"], forbidden_modules: ["config", "core.http", "core.apps", "core.migrations", "core.management", "modules"] });
  });

  it("protects each recorded feature's internals and lets the composition root wire them", () => {
    const contract = config.contracts.find((item) => item.id === "praxis-public-entry-orders");
    expect(contract).toMatchObject({
      type: "protected",
      protected_modules: ["modules.orders.*"],
      allowed_importers: ["modules.orders", "config", "core.apps", "core.migrations", "core.management"],
      ignored_imports: ["** -> modules.orders.api", "modules.*.tests.** -> modules.orders.**"],
    });
  });

  it("writes the call-order contracts with wildcards", () => {
    const views = config.contracts.find((item) => item.id === "praxis-flow-views");
    expect(views).toMatchObject({ source_modules: ["modules.*.views"], forbidden_modules: ["modules.*.repositories"] });
  });

  it("writes one public-entry contract per feature", () => {
    const record = buildArchitectureRecord({ ...INPUTS.django, features: ["orders", "users", "payments"] });
    expect(importLinterConfig(record).contracts.filter((item) => item.type === "protected").map((item) => item.id)).toEqual([
      "praxis-public-entry-orders",
      "praxis-public-entry-payments",
      "praxis-public-entry-users",
    ]);
  });
});

describe("go-arch-lint config", () => {
  const config = goArchLintConfig(recordFor("gin"));
  it("lets the composition root depend on anything and the rest on what the record allows", () => {
    expect(config.deps.root).toEqual({ anyProjectDeps: true });
    expect(config.deps.platform).toEqual({ mayDependOn: ["config", "platform"] });
    expect(config.deps.modules.mayDependOn).toEqual(["config", "platform", "http", "modules"]);
    expect(config.deps.http.mayDependOn).not.toContain("modules");
    expect(config.deps.jobs.mayDependOn).toEqual(["config", "platform", "modules", "jobs", "db"]);
    expect(config.allow.ignoreNotFoundComponents).toBe(true);
    // Passing a module's value into an http function is the inversion that keeps the layers apart.
    expect(config.allow.deepScan).toBe(false);
    expect(config.excludeFiles).toEqual(["^.*_test\\.go$"]);
  });
});

describe("Convex ESLint config", () => {
  const config = convexEslintConfig(recordFor("convex"));
  it("forbids ctx.db everywhere but handler.ts, _shared and tests", () => {
    const base = config.blocks[0];
    expect(base.files).toEqual(["convex/**/*.ts"]);
    expect(base.ignores).toEqual(["convex/_generated/**"]);
    expect(JSON.stringify(base.rules["no-restricted-syntax"])).toContain("MemberExpression[object.name='ctx'][property.name='db']");
    const off = config.blocks.find((block) => block.rules["no-restricted-syntax"] === "off");
    expect(off?.files).toEqual(["convex/*/handler.ts", "convex/_shared/**/*.ts", "convex/**/*.test.ts", "tests/**"]);
  });

  it("requires validators and an access check on every public function", () => {
    expect(config.blocks[0].rules).toMatchObject({
      "@convex-dev/require-args-validator": "error",
      "@convex-dev/require-access-control": "error",
      "@convex-dev/no-filter-in-query": "error",
    });
  });

  it("lets only the config files read process.env", () => {
    const off = config.blocks.find((block) => block.rules["@convex-dev/no-process-env"] === "off");
    expect(off?.files).toEqual(expect.arrayContaining(["convex/_shared/config.ts", "convex/auth.config.ts"]));
  });

  it("imports the plugin's recommended config first", () => {
    const text = renderConvexEslintConfig(recordFor("convex"));
    expect(text).toContain('import convexPlugin from "@convex-dev/eslint-plugin";');
    expect(text.indexOf("...convexPlugin.configs.recommended")).toBeLessThan(text.indexOf('"no-restricted-syntax"'));
  });
});

describe("Supabase checks", () => {
  it("covers the reference patterns' acceptance list", () => {
    const checks = supabaseChecks(recordFor("supabase"));
    expect(checks.map((check) => check.id)).toEqual([
      "rls-enabled",
      "verify-jwt-justified",
      "no-service-role-in-frontend",
      "migration-headers",
      "types-list-tables",
      "env-outside-config",
      "db-lint",
      "pgtap",
      "deno-check",
      "types-fresh",
    ]);
    for (const check of checks) expect(check.fix.length).toBeGreaterThan(10);
    expect(checks.find((check) => check.id === "types-fresh")?.command).toBe(
      "supabase gen types --lang typescript > types/database.ts && git diff --exit-code -- types/database.ts",
    );
  });
});

describe("enforcementFiles", () => {
  it("places each config in the backend folder", () => {
    expect(enforcementFiles(recordFor("express")).map((file) => file.path)).toEqual([".dependency-cruiser.cjs"]);
    expect(enforcementFiles(recordFor("django"))).toMatchObject([{ path: "backend/pyproject.toml", kind: "toml-section", section: "tool.importlinter" }]);
    expect(enforcementFiles(recordFor("gin")).map((file) => file.path)).toEqual([".go-arch-lint.yml"]);
    expect(enforcementFiles(recordFor("convex")).map((file) => file.path)).toEqual(["eslint.architecture.mjs"]);
    expect(enforcementFiles(recordFor("supabase"))).toEqual([]);
  });
});

describe("globsMayOverlap", () => {
  it.each([
    ["src/http/**", "src/http/router.ts", true],
    ["src/http/router.ts", "src/http/**", true],
    ["src/config/**", "src/server.ts", false],
    ["src/server.ts", "src/app.ts", false],
    ["convex/_shared/**", "convex/*/**/*", true],
    ["**/*.test.ts", "src/modules/*/**", true],
    ["supabase/config.toml", "supabase/functions/*/**/*", false],
  ])("%s and %s → %s", (a, b, expected) => {
    expect(globsMayOverlap(a, b)).toBe(expected);
  });
});
