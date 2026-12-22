// convex-test + Vitest for feature flags: FEATURE_FLAGS as on every stack.
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import { isFlagEnabled, parseFeatureFlags } from "../_shared/flags";
import schema from "../schema";
import { modules } from "../test.setup";

const ALICE = { subject: "user_alice", issuer: "https://issuer.example.test" };
const refusedWith = (code: string) => expect.objectContaining({ data: expect.objectContaining({ code }) });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("FEATURE_FLAGS", () => {
  it("parses the shared format and refuses a malformed entry", () => {
    expect(parseFeatureFlags("new-checkout=true, beta=false,x.y=1")).toEqual({ "new-checkout": true, beta: false, "x.y": true });
    expect(parseFeatureFlags(undefined)).toEqual({});
    expect(() => parseFeatureFlags("broken")).toThrow(/name=true/);
    expect(() => parseFeatureFlags("a=maybe")).toThrow(/name=true/);
  });

  it("is off for a flag it does not name", () => {
    vi.stubEnv("FEATURE_FLAGS", "known=true");
    expect(isFlagEnabled("known")).toBe(true);
    expect(isFlagEnabled("unknown")).toBe(false);
  });
});

describe("flags.queries.list", () => {
  it("answers the deployment's flags", async () => {
    vi.stubEnv("FEATURE_FLAGS", "new-editor=true,beta=false");
    const t = convexTest(schema, modules);
    expect(await t.withIdentity(ALICE).query(api.flags.queries.list, {})).toEqual({ "new-editor": true, beta: false });
  });

  it("refuses an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    await expect(t.query(api.flags.queries.list, {})).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("answers another user the same deployment flags", async () => {
    vi.stubEnv("FEATURE_FLAGS", "new-editor=true");
    const t = convexTest(schema, modules);
    expect(await t.withIdentity({ subject: "user_bob" }).query(api.flags.queries.list, {})).toEqual({ "new-editor": true });
  });
});
