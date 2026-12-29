import { describe, expect, it } from "vitest";
import { createAuthService } from "./service.js";

const service = createAuthService({
  users: { idByEmail: async (email) => (email === "ada@example.com" ? 7 : undefined) },
  secret: "for tests",
});

describe("auth module", () => {
  it("signs a known user in and reads the token back", async () => {
    expect(service.userOf(await service.signIn("ada@example.com"))).toBe(7);
    await expect(service.signIn("nobody@example.com")).rejects.toMatchObject({ status: 401, message: "unknown user" });
    expect(service.userOf("nonsense")).toBeUndefined();
  });
});
