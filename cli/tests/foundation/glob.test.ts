import { describe, expect, it } from "vitest";
import { globSource, joinRoot, matchesGlob, normalizePath, relativeToRoot } from "../../src/foundation/glob";

describe("globs", () => {
  it.each([
    ["src/platform/**", "src/platform", true],
    ["src/platform/**", "src/platform/database.ts", true],
    ["src/platform/**", "src/platform/cache/redis.ts", true],
    ["src/platform/**", "src/platformer.ts", false],
    ["src/modules/*/**", "src/modules/orders", true],
    ["src/modules/*/**", "src/modules/orders/routes.ts", true],
    ["src/modules/*/**", "src/modules", false],
    ["convex/*/**/*", "convex/tasks/handler.ts", true],
    ["convex/*/**/*", "convex/tasks/deep/x.ts", true],
    ["convex/*/**/*", "convex/schema.ts", false],
    ["**/*.test.ts", "orders.test.ts", true],
    ["**/*.test.ts", "src/modules/orders/orders.test.ts", true],
    ["**/*.test.ts", "src/modules/orders/orders.test.tsx", false],
    ["tests/**/test_*.py", "tests/test_a.py", true],
    ["tests/**/test_*.py", "tests/unit/test_a.py", true],
    ["tests/**/test_*.py", "tests/unit/a.py", false],
    ["src/server.ts", "src/server.ts", true],
    ["src/server.ts", "src/serverXts", false],
    ["core/config.py", "core/config.py", true],
    ["file?.ts", "file1.ts", true],
    ["file?.ts", "file/.ts", false],
    ["**", "anything/at/all", true],
  ])("%s matches %s: %s", (glob, path, expected) => {
    expect(matchesGlob(path, glob)).toBe(expected);
  });

  it("produces regular expressions without nested quantifiers (dependency-cruiser refuses those)", () => {
    for (const glob of ["src/platform/**", "**/*.test.ts", "a/**/b", "src/modules/*/**"]) {
      expect(globSource(glob)).not.toMatch(/\)[?*+]/);
    }
  });

  it("normalises paths", () => {
    expect(normalizePath("./src\\modules//orders/")).toBe("src/modules/orders");
    expect(normalizePath(".")).toBe("");
    expect(normalizePath("/abs/path")).toBe("abs/path");
  });

  it("joins and relativises against a root", () => {
    expect(joinRoot("", "src/a.ts")).toBe("src/a.ts");
    expect(joinRoot("backend", "src/a.ts")).toBe("backend/src/a.ts");
    expect(relativeToRoot("backend", "backend/src/a.ts")).toBe("src/a.ts");
    expect(relativeToRoot("backend", "backend")).toBe("");
    expect(relativeToRoot("backend", "backendish/a.ts")).toBeUndefined();
    expect(relativeToRoot("", "a.ts")).toBe("a.ts");
  });
});
