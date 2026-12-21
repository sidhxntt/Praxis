import { describe, expect, it } from "vitest";
import { proposeConfig } from "../../src/cli/propose";
import { resolveModules } from "../../src/config/resolver";
import { validateConfig } from "../../src/config/schema";

const DESCRIPTIONS = [
  "a booking site for my yoga studio where clients log in",
  "a landing page for my AI voice receptionist startup",
  "a blog about gardening",
  "REST API for inventory with mongodb, no auth",
  "production Go API on Kubernetes with Kafka events and uploads to S3 on AWS",
  "a minimal django backend",
  "a fullstack app without a database",
  "an online store where customers pay and get emails, deploy on vercel and railway",
  "a portfolio for a film photographer",
  "an internal dashboard for our support team with login",
  "something",
  "",
];

function choice(description: string, field: string) {
  return proposeConfig(description).explanations.find((item) => item.field === field)?.value;
}

describe("proposeConfig", () => {
  it.each(DESCRIPTIONS)("always returns a configuration Praxis accepts: %j", (description) => {
    const proposal = proposeConfig(description);
    expect(() => resolveModules(validateConfig(proposal.config))).not.toThrow();
    expect(proposal.summary.length).toBeGreaterThan(10);
  });

  it.each(DESCRIPTIONS)("explains every top-level choice in one line: %j", (description) => {
    const { config, explanations } = proposeConfig(description);
    const explained = new Set(explanations.map((item) => item.field.split(".")[0]));
    for (const key of Object.keys(config)) {
      if (key === "schemaVersion") continue;
      expect(explained, `${key} is explained`).toContain(key);
    }
    for (const item of explanations) {
      expect(item.why).not.toContain("\n");
      expect(item.why.length).toBeGreaterThan(5);
    }
  });

  it("is deterministic", () => {
    for (const description of DESCRIPTIONS) {
      expect(proposeConfig(description)).toEqual(proposeConfig(description));
    }
  });

  it("reads the kind of project from plain words", () => {
    expect(proposeConfig("a blog about gardening").config).toMatchObject({ projectType: "frontend", frontend: { framework: "astro" } });
    expect(proposeConfig("REST API for inventory with mongodb, no auth").config).toMatchObject({
      projectType: "backend",
      backend: { database: "mongo", auth: "none" },
    });
    expect(proposeConfig("a booking site for my yoga studio where clients log in").config).toMatchObject({
      name: "yoga-studio",
      projectType: "fullstack",
      backend: { database: "postgres", auth: "self-hosted" },
    });
    expect(proposeConfig("an internal dashboard for our support team with login").config).toMatchObject({
      frontend: { framework: "vite" },
    });
  });

  it("picks a landing-page hero from the subject", () => {
    expect(choice("a landing page for my AI voice receptionist startup", "frontend.ui")).toEqual({ mode: "template", style: "ora" });
    expect(choice("a portfolio for a film photographer", "frontend.ui")).toEqual({ mode: "template", style: "leo" });
    expect(choice("a landing page for my vue app", "frontend.ui")).toEqual({ mode: "starter" });
  });

  it("honours negation", () => {
    expect(proposeConfig("a fullstack app without a database").config).toMatchObject({
      projectType: "fullstack",
      backend: { database: "none", auth: "none" },
    });
    expect(choice("a django api with no redis and no background jobs", "pro.requestedCapabilities")).toEqual(
      ["redis-cache", "background-jobs", "sentry", "prometheus", "opentelemetry", "nginx"],
    );
    const pro = proposeConfig("a django api with no redis and no background jobs").config;
    expect(pro.projectType === "pro-backend" && pro.pro.requestedCapabilities).not.toContain("redis-cache");
  });

  it("builds Pro backends from production and stack words", () => {
    const { config, notes } = proposeConfig("production Go API on Kubernetes with Kafka events and uploads to S3 on AWS");
    expect(config).toMatchObject({ projectType: "pro-backend", pro: { stack: "go-gin", cloud: "aws" } });
    if (config.projectType !== "pro-backend") throw new Error("expected Pro");
    expect(config.pro.resolvedCapabilities).toEqual(expect.arrayContaining(["kafka", "object-storage", "kubernetes", "terraform"]));
    expect(notes).toEqual([]);
    expect(proposeConfig("a minimal django backend").config).toMatchObject({
      pro: { stack: "python-django", requestedCapabilities: [] },
    });
  });

  it("says what Praxis does not generate instead of guessing", () => {
    expect(proposeConfig("an online store where customers pay").notes.join(" ")).toContain("does not generate payments");
    expect(proposeConfig("a sveltekit site").notes.join(" ")).toContain("framework is not offered");
    expect(proposeConfig("a Go API with a react dashboard").notes.join(" ")).toContain("Pro builds backends only");
  });

  it("drops hosts that cannot serve the project and says why", () => {
    const { config, notes } = proposeConfig("a REST API deployed on vercel");
    expect(config).toMatchObject({ projectType: "backend", deployment: [] });
    expect(notes.join(" ")).toContain("Vercel hosts frontends");
    const api = proposeConfig("a REST API deployed on netlify");
    expect(api.config).toMatchObject({ projectType: "backend", deployment: [] });
    expect(api.notes.join(" ")).toContain("Netlify hosts frontends");
  });

  it("deploys a site with a frontend to Netlify when Netlify is named", () => {
    const { config } = proposeConfig("a portfolio site for my photography, hosted on netlify with docker");
    expect(config.projectType).not.toBe("backend");
    expect(config.deployment).toEqual(["netlify", "docker"]);
  });

  it("uses the given name", () => {
    expect(proposeConfig("a blog", { name: "notes" }).config.name).toBe("notes");
  });
});
