import { describe, expect, it } from "vitest";
import { defineAbilityFor, userRoles } from "../../src/http/policy.js";

describe("the access policy (src/http/policy.ts)", () => {
  it("lets every signed-in user read only their own role assignments", () => {
    const ability = defineAbilityFor({ id: "user-1", roles: [] });
    expect(ability.can("read", userRoles("user-1"))).toBe(true);
    expect(ability.can("read", userRoles("user-2"))).toBe(false);
    expect(ability.can("update", userRoles("user-1"))).toBe(false);
    expect(ability.can("read", "Admin")).toBe(false);
  });

  it("lets an admin do everything", () => {
    const ability = defineAbilityFor({ id: "admin-1", roles: ["admin"] });
    expect(ability.can("read", "Admin")).toBe(true);
    expect(ability.can("update", userRoles("user-2"))).toBe(true);
    expect(ability.can("delete", "UserRole")).toBe(true);
  });

  it("grants nothing for a role it does not know", () => {
    const ability = defineAbilityFor({ id: "user-1", roles: ["owner"] });
    expect(ability.can("read", "Admin")).toBe(false);
  });
});
