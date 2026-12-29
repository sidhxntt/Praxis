import { describe, expect, it } from "vitest";
import { normalizeConfig } from "../../src/config/normalize";
import { toConfigRecord } from "../../src/config/record";
import { validateConfig } from "../../src/config/schema";
import { toEngineConfig } from "../../src/config/view";

const record = (exclude?: unknown) => ({
  schemaVersion: 4,
  name: "shop",
  shape: "backend",
  backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
  packageManager: "npm",
  ...(exclude === undefined ? {} : { exclude }),
});

describe("the exclude list in praxis.config.json", () => {
  it("is kept by the parser, the engine view and the written record, before the provenance", () => {
    const exclude = [".github/workflows/ci.yml", "k8s/", "docs/**", "!docs/decisions/"];
    const { config } = normalizeConfig(record(exclude));
    expect(config.exclude).toEqual(exclude);
    expect(toConfigRecord(toEngineConfig(config)).exclude).toEqual(exclude);
    const keys = Object.keys(toConfigRecord(config, "2.6.0"));
    expect(keys.indexOf("exclude")).toBe(keys.indexOf("modules") - 1);
    // A second pass through the engine view, as the lifecycle commands do, keeps it too.
    expect(toConfigRecord(validateConfig(toConfigRecord(toEngineConfig(config)))).exclude).toEqual(exclude);
  });

  it("is absent unless the project has one", () => {
    expect(toConfigRecord(normalizeConfig(record()).config)).not.toHaveProperty("exclude");
  });

  it.each([
    [["praxis.config.json"], /exclude: no pattern may cover praxis\.config\.json/],
    [["*.json"], /no pattern may cover praxis\.config\.json/],
    [["**"], /no pattern may cover/],
    [["k8s\\"], /exclude\.0 is malformed: a gitignore-style pattern with forward slashes/],
    [["# a comment"], /is malformed: a gitignore-style pattern/],
    ["k8s/", /exclude must be a list/],
    [[""], /exclude/],
  ])("refuses %j", (exclude, message) => {
    expect(() => normalizeConfig(record(exclude))).toThrow(message);
  });
});
