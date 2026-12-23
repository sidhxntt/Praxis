import { describe, expect, it } from "vitest";
import { buildApp, readError, withServer } from "../../../test/support/app.js";

describe("auth module (Supabase Auth)", () => {
  it("refuses /api/v1/me without a token, and with one Supabase refuses", async () => {
    const { app } = buildApp();
    await withServer(app, async (base) => {
      const missing = await fetch(`${base}/api/v1/me`);
      expect(missing.status).toBe(401);
      expect((await readError(missing)).code).toBe("unauthorized");
      const forged = await fetch(`${base}/api/v1/me`, { headers: { Authorization: "Bearer forged.token.value" } });
      expect(forged.status).toBe(401);
    });
  });
});
