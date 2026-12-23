import { afterEach, describe, expect, it } from "vitest";
import { createFlags, type FlagsAdapter } from "../../src/platform/flags.js";
import { createLogger } from "../../src/platform/logger.js";
import { testConfig } from "../support/app.js";

const logger = createLogger({ level: "silent", service: "test" });
let flags: FlagsAdapter | undefined;

afterEach(async () => {
  await flags?.stop!();
  flags = undefined;
});

describe("FEATURE_FLAGS", () => {
  it("parses the Go format: name=value pairs, spaces around entries, ParseBool's spellings", () => {
    expect(testConfig({ FEATURE_FLAGS: " new-checkout=true, beta.search=0 ,legacy_ui=F,v2=TRUE ," }).flags.definitions).toEqual({
      "new-checkout": true,
      "beta.search": false,
      legacy_ui: false,
      v2: true,
    });
    expect(testConfig({ FEATURE_FLAGS: "" }).flags.definitions).toEqual({});
    expect(testConfig().flags.definitions).toEqual({});
  });

  it("stops startup on an entry without a value, a bad name or a value that is not a boolean", () => {
    expect(() => testConfig({ FEATURE_FLAGS: "not-a-flag" })).toThrow(
      'Invalid configuration: FEATURE_FLAGS entry "not-a-flag" must look like name=true',
    );
    expect(() => testConfig({ FEATURE_FLAGS: "bad name=true" })).toThrow(/entry "bad name=true" must look like name=true/);
    expect(() => testConfig({ FEATURE_FLAGS: "beta=yes" })).toThrow(/entry "beta=yes" needs a true or false value/);
    expect(() => testConfig({ FEATURE_FLAGS: `${"x".repeat(65)}=true` })).toThrow(/must look like name=true/);
  });
});

describe("OpenFeature flags adapter", () => {
  it("evaluates enabled and disabled flags, and falls back for an unknown flag", async () => {
    flags = createFlags(testConfig({ FEATURE_FLAGS: "on=true,off=false" }).flags, logger, "test-flags");
    await flags.start!();
    expect(await flags.enabled("on", false, "user-1")).toBe(true);
    expect(await flags.enabled("off", true, "user-1")).toBe(false);
    expect(await flags.enabled("unknown", true)).toBe(true);
    expect(await flags.enabled("unknown", false)).toBe(false);
    const details = await flags.client.getBooleanDetails("unknown", true);
    expect(details.errorCode).toBe("FLAG_NOT_FOUND");
  });

  it("answers with the fallback before the provider has started", async () => {
    flags = createFlags(testConfig({ FEATURE_FLAGS: "on=true" }).flags, logger, "test-flags-unstarted");
    expect(await flags.enabled("on", false)).toBe(false);
  });
});
