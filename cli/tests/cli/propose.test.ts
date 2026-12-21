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
      // MongoDB is no longer offered (F2).
      backend: { database: "postgres", auth: "none" },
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
      // Every server backend includes PostgreSQL in 2.0.
      backend: { database: "postgres", auth: "none" },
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

/**
 * The project type, framework, hosts, package manager and name each come from
 * the description, or from a default whose reason says so (#129).
 */
const TABLE: Array<{
  description: string;
  type: string;
  framework?: string;
  deploy: string[];
  packageManager?: string;
  name: string;
}> = [
  // The exact description from #129.
  { description: "a Next.js frontend deployed on Netlify, pnpm", type: "frontend", framework: "next", deploy: ["netlify"], packageManager: "pnpm", name: "my-app" },
  // Frontend words, with no backend signal.
  { description: "a front-end in Vue", type: "frontend", framework: "vue", deploy: [], name: "my-app" },
  { description: "an Astro static site on Vercel", type: "frontend", framework: "astro", deploy: ["vercel"], name: "my-app" },
  { description: "a website for my bakery", type: "frontend", framework: "next", deploy: [], name: "bakery" },
  { description: "a landing page, yarn", type: "frontend", framework: "next", deploy: [], packageManager: "yarn", name: "my-app" },
  { description: "a Next.js frontend with no backend", type: "frontend", framework: "next", deploy: [], name: "my-app" },
  // A frontend framework on a frontend host, and nothing that needs a server.
  { description: "a Next.js app on Vercel", type: "frontend", framework: "next", deploy: ["vercel"], name: "my-app" },
  { description: "a React app deployed to Netlify with bun", type: "frontend", framework: "vite", deploy: ["netlify"], packageManager: "bun", name: "my-app" },
  // Backend words, with no frontend signal.
  { description: "a REST API with Express, deployed on Railway, pnpm", type: "backend", deploy: ["railway"], packageManager: "pnpm", name: "my-app" },
  { description: "an Express server for Stripe webhooks", type: "backend", deploy: [], name: "my-app" },
  { description: "a backend with a postgres database and auth", type: "backend", deploy: [], name: "my-app" },
  // Both, or screens with something that needs a server.
  { description: "a Vue frontend with an API", type: "fullstack", framework: "vue", deploy: [], name: "my-app" },
  { description: "a Next.js frontend with Clerk auth on Vercel", type: "fullstack", framework: "next", deploy: ["vercel"], name: "my-app" },
  { description: "a React dashboard backed by a postgres database", type: "fullstack", framework: "vite", deploy: [], name: "my-app" },
  { description: "a Next.js app on Vercel with redis caching", type: "fullstack", framework: "next", deploy: ["vercel"], name: "my-app" },
  { description: "a full-stack app", type: "fullstack", framework: "next", deploy: [], name: "my-app" },
  // Pro keeps today's behaviour.
  { description: "production Go API on Kubernetes", type: "pro-backend", deploy: [], name: "my-app" },
  { description: "a minimal django backend called ledger", type: "pro-backend", deploy: [], name: "ledger" },
  // Names the description gives.
  { description: "an app called Moonlight Notes, built with Next.js and deployed on Vercel", type: "frontend", framework: "next", deploy: ["vercel"], name: "moonlight-notes" },
  { description: "a Vue app named tidepool with login", type: "fullstack", framework: "vue", deploy: [], name: "tidepool" },
  { description: "a \"Harbor Lights\" landing page", type: "frontend", framework: "next", deploy: [], name: "harbor-lights" },
  { description: "a habit tracker app with accounts", type: "fullstack", framework: "next", deploy: [], name: "habit-tracker" },
  { description: "a booking site for my yoga studio", type: "fullstack", framework: "next", deploy: [], name: "yoga-studio" },
  // No signal at all: the default, said honestly.
  { description: "something", type: "fullstack", framework: "next", deploy: [], name: "my-app" },
  { description: "", type: "fullstack", framework: "next", deploy: [], name: "my-app" },
  { description: "deployed with pnpm", type: "fullstack", framework: "next", deploy: [], packageManager: "pnpm", name: "my-app" },
];

describe("proposeConfig reads type, framework, hosts, package manager and name from the description", () => {
  it.each(TABLE)("$description", ({ description, type, framework, deploy, packageManager, name }) => {
    const { config } = proposeConfig(description);
    expect(config.projectType).toBe(type);
    expect(config.name).toBe(name);
    if (config.projectType === "pro-backend") return;
    expect(config.frontend?.framework).toBe(framework);
    expect(config.deployment).toEqual(deploy);
    expect(config.packageManager).toBe(packageManager ?? "npm");
    expect(config.backend === undefined).toBe(type === "frontend");
    expect(config.frontend === undefined).toBe(type === "backend");
  });

  it("explains a frontend by what the description said, not by a default (#129)", () => {
    const why = choiceWhy("a Next.js frontend deployed on Netlify, pnpm", "projectType");
    expect(why).toContain("\"frontend\"");
    expect(why).not.toContain("Nothing");
    expect(choiceWhy("a Next.js app on Netlify", "projectType")).toContain("Netlify hosts frontends");
  });

  it("says plainly when nothing narrowed the type down", () => {
    expect(choiceWhy("something", "projectType")).toMatch(/^Nothing in the description says whether it has screens, an API or both/);
    expect(choiceWhy("a Next.js app", "projectType")).toContain("nothing said whether they need an API");
  });

  it("never builds a name from filler words", () => {
    for (const description of [
      "a Next.js frontend deployed on Netlify, pnpm",
      "a React SPA hosted on Vercel using yarn",
      "a production-ready Express backend on Docker",
      "frontend deployed pnpm",
      "a mobile app",
    ]) {
      expect(proposeConfig(description).config.name, description).toBe("my-app");
    }
    expect(choiceWhy("a Next.js frontend deployed on Netlify, pnpm", "name")).toContain("gives no name");
  });

  it("keeps the slug rules for names the description gives", () => {
    expect(proposeConfig("a site called 2048 Clone").config.name).toBe("app-2048-clone");
    expect(proposeConfig("an app named My_Shop.v2").config.name).toBe("my-shop-v2");
  });

  it("drops a frontend host when the description asks for a backend only", () => {
    const { config, notes } = proposeConfig("an Express API on Vercel");
    expect(config).toMatchObject({ projectType: "backend", deployment: [] });
    expect(notes.join(" ")).toContain("Vercel hosts frontends");
  });
});

function choiceWhy(description: string, field: string) {
  return proposeConfig(description).explanations.find((item) => item.field === field)?.why;
}
