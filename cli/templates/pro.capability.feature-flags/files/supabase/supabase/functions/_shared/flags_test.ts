import { assertEquals, assertThrows } from "@std/assert";
import { ConfigError } from "./config.ts";
import { createFlags, parseFeatureFlags } from "./flags.ts";

Deno.test("FEATURE_FLAGS parses name=true|false pairs and refuses anything else", () => {
  assertEquals([...parseFeatureFlags("new_editor=true, beta=false")], [["new_editor", true], ["beta", false]]);
  assertEquals(parseFeatureFlags(undefined).size, 0);
  assertThrows(() => parseFeatureFlags("new_editor=yes"), ConfigError);
  assertThrows(() => parseFeatureFlags("Bad=true"), ConfigError);
});

Deno.test("the environment overrides the table, and an unknown flag is off", async () => {
  let reads = 0;
  const query = () => {
    reads += 1;
    return Promise.resolve({
      data: [{ key: "new_editor", enabled: true }, { key: "beta", enabled: true }],
      error: null,
    });
  };
  const flags = createFlags(query, new Map([["beta", false]]));
  assertEquals(await flags.isEnabled("new_editor"), true);
  assertEquals(await flags.isEnabled("beta"), false);
  assertEquals(await flags.isEnabled("missing"), false);
  assertEquals(reads, 1, "the table is read once per instance");
});

Deno.test("a failed read means off, and is retried", async () => {
  let reads = 0;
  const flags = createFlags(() => {
    reads += 1;
    return Promise.resolve({ data: null, error: new Error("unavailable") });
  }, new Map());
  assertEquals(await flags.isEnabled("new_editor"), false);
  assertEquals(await flags.isEnabled("new_editor"), false);
  assertEquals(reads, 2);
});
