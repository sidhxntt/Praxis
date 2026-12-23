import { describe, expect, it } from "vitest";
import {
  CAPABILITIES,
  CAPABILITY_IMPLICATIONS,
  REQUESTABLE_CAPABILITIES,
  resolveCapabilities,
  serverlessCapabilities,
  serverlessRefusal,
} from "../../src/config/capabilities";
import * as pro from "../../src/config/pro";

describe("the capability catalog (config/capabilities.ts)", () => {
  it("keeps all 29 capabilities, with their 1.x IDs and implications", () => {
    expect(CAPABILITIES).toHaveLength(29);
    expect(CAPABILITY_IMPLICATIONS["fine-grained-auth"]).toEqual(["jwt-auth"]);
    expect(resolveCapabilities(["email-tasks"])).toEqual(["redis-cache", "background-jobs", "email-tasks"]);
  });

  it("leaves the authentication and infrastructure capabilities out of the requestable list", () => {
    expect(REQUESTABLE_CAPABILITIES).toHaveLength(24);
    for (const id of ["jwt-auth", "social-auth", "fine-grained-auth", "kubernetes", "terraform"]) {
      expect(REQUESTABLE_CAPABILITIES).not.toContain(id);
    }
  });

  it("is re-exported under the 1.x names from config/pro.ts for one release", () => {
    expect(pro.proCapabilities).toBe(CAPABILITIES);
    expect(pro.PRO_CAPABILITY_IMPLICATIONS).toBe(CAPABILITY_IMPLICATIONS);
    expect(pro.resolveProCapabilities(["terraform"])).toEqual(resolveCapabilities(["terraform"]));
    expect(pro.isProCapability("sentry")).toBe(true);
    expect(pro.isProCapability("memcached")).toBe(false);
  });

  it("says which capabilities apply on each serverless platform (spec 6.4), with a reason for each refusal", () => {
    const applies = ["social-auth", "fine-grained-auth", "background-jobs", "scheduled-jobs", "email-tasks", "object-storage",
      "search", "realtime", "feature-flags", "seed-data", "sentry", "synthetic-monitoring", "load-testing"];
    expect(serverlessCapabilities("convex")).toEqual(CAPABILITIES.filter((id) => applies.includes(id)));
    // compliance-audit applies on Supabase as an append-only audit table filled by triggers.
    expect(serverlessCapabilities("supabase")).toEqual(CAPABILITIES.filter((id) => applies.includes(id) || id === "compliance-audit"));
    for (const capability of CAPABILITIES.filter((id) => !applies.includes(id))) {
      for (const platform of ["convex", "supabase"] as const) {
        if (platform === "supabase" && capability === "compliance-audit") continue;
        const reason = serverlessRefusal(capability, platform);
        expect(reason, `${capability} on ${platform}`).toMatch(new RegExp(`^${capability} `));
        expect(reason!.split("\n")).toHaveLength(1);
      }
    }
  });

  it("drops an implication the platform provides itself", () => {
    const keep = (implied: (typeof CAPABILITIES)[number]) => !serverlessRefusal(implied, "convex");
    expect(resolveCapabilities(["realtime", "fine-grained-auth"], keep)).toEqual(["fine-grained-auth", "realtime"]);
  });
});
