import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The redirect packages for near spellings (RELEASING.md, "Look-alike package
// names") must be able to install the CLI this repository releases.
describe("look-alike redirect packages", () => {
  it("forward to a range that includes the current major", async () => {
    const script = await readFile(path.resolve("../scripts/register-lookalike-names.sh"), "utf8");
    const floor = script.match(/^TARGET_RANGE=">=(\d+)\.\d+\.\d+"$/m)?.[1];
    const { version } = JSON.parse(await readFile(path.resolve("package.json"), "utf8")) as { version: string };
    expect(Number(floor)).toBeLessThanOrEqual(Number(version.split(".")[0]));
    expect(Number(floor)).toBeGreaterThanOrEqual(2);
  });
});
