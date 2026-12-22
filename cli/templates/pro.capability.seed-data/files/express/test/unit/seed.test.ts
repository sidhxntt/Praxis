import { describe, expect, it } from "vitest";
import { loadSeedConfig } from "../../src/config/index.js";

const base = { DATABASE_URL: "postgresql://app:app@127.0.0.1:1/app" };

describe("the seed's configuration", () => {
  it("needs only the database and the SEED_* values, not the API's settings", () => {
    const config = loadSeedConfig({ ...base, SEED_METADATA_VALUE: "staging" });
    expect(config.seed).toEqual({ metadataValue: "staging", admin: undefined });
    expect(config.database.url).toBe(base.DATABASE_URL);
    expect(loadSeedConfig(base).seed.metadataValue).toBe("seeded");
  });

  it("names the variable at fault", () => {
    expect(() => loadSeedConfig({})).toThrow("DATABASE_URL is required");
    expect(() => loadSeedConfig({ ...base, SEED_ADMIN_EMAIL: "admin@example.com" })).toThrow("SEED_ADMIN_PASSWORD must be set together");
    expect(() => loadSeedConfig({ ...base, SEED_ADMIN_EMAIL: "admin", SEED_ADMIN_PASSWORD: "long-enough-password" })).toThrow(
      "SEED_ADMIN_EMAIL",
    );
    expect(() => loadSeedConfig({ ...base, SEED_ADMIN_EMAIL: "admin@example.com", SEED_ADMIN_PASSWORD: "short" })).toThrow(
      "SEED_ADMIN_PASSWORD must be at least 12 characters",
    );
  });

  it("reads the admin account when both values are set", () => {
    const config = loadSeedConfig({ ...base, SEED_ADMIN_EMAIL: " Admin@Example.com ", SEED_ADMIN_PASSWORD: "long-enough-password" });
    expect(config.seed.admin).toEqual({ email: "admin@example.com", password: "long-enough-password" });
  });

  it("refuses example placeholders in production", () => {
    expect(() =>
      loadSeedConfig({
        ...base,
        NODE_ENV: "production",
        SEED_ADMIN_EMAIL: "admin@example.com",
        SEED_ADMIN_PASSWORD: "change-me-change-me",
      }),
    ).toThrow('SEED_ADMIN_PASSWORD still contains the example placeholder "change-me"');
  });
});
