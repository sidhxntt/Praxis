import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The repository's own GitHub workflows (not the ones Praxis generates).
const workflows = path.resolve("../.github/workflows");

describe("repository CI workflows", () => {
  it("excludes only test files that exist", async () => {
    const ci = await readFile(path.join(workflows, "ci.yml"), "utf8");
    const excluded = [...ci.matchAll(/--exclude\s+(\S+)/g)].map((match) => match[1]);
    expect(excluded.length).toBeGreaterThan(0);
    expect(excluded.filter((file) => !existsSync(path.resolve(file)))).toEqual([]);
  });

  it("opens every hero in a browser for next-ts and vite-ts", async () => {
    const workflow = await readFile(path.join(workflows, "heroes-browser.yml"), "utf8");
    expect(workflow).toMatch(/target:\s*\[next-ts, vite-ts\]/);
    expect(workflow).toContain("PRAXIS_HERO_BROWSER: ${{ matrix.target }}");
    expect(workflow).toContain("vitest run tests/ui/heroesBrowser.test.ts");
    expect(workflow).toContain("playwright install --with-deps chromium");
  });
});
