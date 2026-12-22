import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  convexModulePaths,
  ConvexCodegenError,
  declaredEnv,
  expectedConvexGenerated,
  renderConvexApi,
  renderConvexServerTypes,
} from "../../src/generators/convex/codegen";

const TEMPLATE_ROOT = path.resolve(__dirname, "../../templates/serverless.convex/files/root");
const read = (file: string) => readFileSync(path.join(TEMPLATE_ROOT, file), "utf8");

describe("Convex codegen, rendered offline", () => {
  it("renders exactly what npx convex codegen wrote for the template (the shipped _generated files)", async () => {
    const expected = await expectedConvexGenerated(TEMPLATE_ROOT);
    expect(expected["convex/_generated/api.d.ts"]).toBe(read("convex/_generated/api.d.ts"));
    expect(expected["convex/_generated/server.d.ts"]).toBe(read("convex/_generated/server.d.ts"));
  });

  it("lists function modules the way Convex does: no schema, no _generated, no file with two dots", () => {
    expect(convexModulePaths([
      "schema.ts",
      "http.ts",
      "crons.ts",
      "auth.config.ts",
      "convex.config.ts",
      "test.setup.ts",
      "README.md",
      "_generated/api.d.ts",
      "_shared/limits.json",
      "tasks/handler.test.ts",
      "tasks/queries.ts",
      "_shared/auth.ts",
    ])).toEqual(["_shared/auth", "crons", "http", "tasks/queries"]);
  });

  it("adds a module a generator writes, through pending files", async () => {
    const expected = await expectedConvexGenerated(TEMPLATE_ROOT, { "convex/tasks/queries.ts": "export {};\n" });
    expect(expected["convex/_generated/api.d.ts"]).toContain('import type * as tasks_queries from "../tasks/queries.js";');
    expect(expected["convex/_generated/api.d.ts"]).toContain('  "tasks/queries": typeof tasks_queries;');
  });

  it("types declared variables as Convex does, sorted by name after the two platform ones", () => {
    const env = declaredEnv(`defineApp({ env: {
      // a comment
      ZED: v.optional(v.string()),
      ALPHA: v.string(),
      MODE: v.optional(v.union(v.literal("a"), v.literal("b"))),
    } })`);
    expect(env).toEqual([
      { name: "ALPHA", type: "string" },
      { name: "MODE", type: '"a" | "b" | undefined' },
      { name: "ZED", type: "string | undefined" },
    ]);
    const server = renderConvexServerTypes(read("convex/_generated/server.d.ts"), env);
    expect(server).toContain("type Env = {\n  readonly CONVEX_CLOUD_URL: string;\n  readonly CONVEX_SITE_URL: string;\n  readonly ALPHA: string;\n");
  });

  it("reads validators Prettier wrapped over several lines with trailing commas", () => {
    const env = declaredEnv(`defineApp({ env: {
      REVIEW_PROVIDER_ENABLED: v.optional(
        v.union(v.literal("true"), v.literal("false")),
      ),
      LONG: v.literal(
        "a-long-literal-value",
      ),
    } })`);
    expect(env).toEqual([
      { name: "LONG", type: '"a-long-literal-value"' },
      { name: "REVIEW_PROVIDER_ENABLED", type: '"true" | "false" | undefined' },
    ]);
  });

  it("refuses a validator an environment variable cannot have", () => {
    expect(() => declaredEnv("defineApp({ env: { PORT: v.number() } })")).toThrow(ConvexCodegenError);
  });

  it("renders an empty API for a project without modules", () => {
    expect(renderConvexApi([])).toContain("declare const fullApi: ApiFromModules<{\n}>;");
  });
});
