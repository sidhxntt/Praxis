import { describe, expect, it } from "vitest";
import { proposeConfig } from "../../src/cli/propose";
import { resolveModules } from "../../src/config/resolver";
import { validateConfig } from "../../src/config/schema";
import { PraxisConfigV4 } from "../../src/config/v4";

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
  "a serverless chat app with realtime updates",
  "a Supabase backend for a todo app with row level security and file uploads",
  "a Next.js app on Convex with Clerk sign in and preview deployments",
  "a Go API with a react dashboard",
  "something",
  "",
];

function choice(description: string, field: string) {
  return proposeConfig(description).explanations.find((item) => item.field === field)?.value;
}

function choiceWhy(description: string, field: string) {
  return proposeConfig(description).explanations.find((item) => item.field === field)?.why;
}

const deployment = (config: PraxisConfigV4) => [
  ...(config.backend?.architecture === "server" ? config.backend.deployment : []),
  ...(config.frontend?.deployment ?? []),
].filter((target, index, all) => all.indexOf(target) === index);

describe("proposeConfig", () => {
  it.each(DESCRIPTIONS)("always returns a schema version 4 configuration this build composes: %j", (description) => {
    const proposal = proposeConfig(description);
    expect(proposal.config.schemaVersion).toBe(4);
    expect(() => resolveModules(validateConfig(proposal.config))).not.toThrow();
    expect(proposal.summary.length).toBeGreaterThan(10);
    // Plain JSON, as praxis.config.json and --config read it.
    expect(JSON.parse(JSON.stringify(proposal.config))).toEqual(proposal.config);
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

  it("speaks of one product, with no Flow or Pro", () => {
    for (const description of DESCRIPTIONS) {
      const proposal = proposeConfig(description);
      const text = [proposal.summary, ...proposal.notes, ...proposal.explanations.map((item) => item.why)].join("\n");
      expect(text, description).not.toMatch(/\b(Flow|Pro)\b|self-hosted/);
    }
  });

  it("reads the kind of project from plain words", () => {
    expect(proposeConfig("a blog about gardening").config).toMatchObject({ shape: "frontend", frontend: { framework: "astro" } });
    expect(proposeConfig("a booking site for my yoga studio where clients log in").config).toMatchObject({
      name: "yoga-studio",
      shape: "fullstack",
      backend: { architecture: "server", stack: "express", database: "postgres", auth: { provider: "jwt" } },
    });
    expect(proposeConfig("an internal dashboard for our support team with login").config).toMatchObject({
      frontend: { framework: "vite" },
    });
  });

  it("names Convex as the document-style option when MongoDB is asked for", () => {
    const { config } = proposeConfig("REST API for inventory with mongodb, no auth");
    expect(config).toMatchObject({ shape: "backend", backend: { architecture: "serverless", platform: "convex" } });
    expect(choiceWhy("REST API for inventory with mongodb, no auth", "backend.architecture")).toContain("Convex");
    // With a server stack named, MongoDB becomes PostgreSQL (F2).
    expect(proposeConfig("an Express API with mongodb").config).toMatchObject({ backend: { architecture: "server", stack: "express", database: "postgres" } });
  });

  it("proposes a serverless backend from serverless words, Convex or Supabase", () => {
    expect(proposeConfig("a serverless chat app with realtime updates").config).toMatchObject({
      shape: "fullstack",
      backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" }, environments: ["dev", "prod"] },
    });
    const supabase = proposeConfig("a Supabase backend for a todo app with row level security and file uploads");
    expect(supabase.config).toMatchObject({ shape: "backend", backend: { architecture: "serverless", platform: "supabase" } });
    expect(supabase.config.packageManager).toBe("npm");
    const convex = proposeConfig("a Next.js app on Convex with Clerk sign in and preview deployments").config;
    expect(convex).toMatchObject({
      shape: "fullstack",
      frontend: { framework: "next" },
      backend: { architecture: "serverless", platform: "convex", auth: { provider: "clerk" }, environments: ["dev", "prod", "preview"] },
    });
    // A capability the platform manages itself is refused with the reason, not proposed.
    const metrics = proposeConfig("a serverless api on convex with prometheus metrics");
    expect(metrics.config.backend?.capabilities.requested ?? []).not.toContain("prometheus");
    expect(metrics.notes.join(" ")).toContain("platform-managed");
  });

  it("picks a landing-page hero from the subject", () => {
    expect(choice("a landing page for my AI voice receptionist startup", "frontend.ui")).toEqual({ mode: "template", style: "ora" });
    expect(choice("a portfolio for a film photographer", "frontend.ui")).toEqual({ mode: "template", style: "leo" });
    expect(choice("a landing page for my vue app", "frontend.ui")).toEqual({ mode: "starter" });
  });

  it("honours negation", () => {
    expect(proposeConfig("a fullstack app without a database").config).toMatchObject({
      shape: "fullstack",
      // Every server backend includes PostgreSQL in 2.0.
      backend: { database: "postgres", auth: { provider: "none" } },
    });
    const config = proposeConfig("a django api with no redis and no background jobs").config;
    expect(config.backend?.capabilities.requested).toEqual(["sentry", "prometheus", "opentelemetry", "nginx"]);
  });

  it("builds Django and Gin backends from stack words, with the recommended capabilities", () => {
    const { config, notes } = proposeConfig("production Go API on Kubernetes with Kafka events and uploads to S3 on AWS");
    expect(config).toMatchObject({ shape: "backend", backend: { architecture: "server", stack: "gin", infrastructure: { kubernetes: true, terraform: "aws" } } });
    expect(config.backend?.capabilities.resolved).toEqual(expect.arrayContaining(["kafka", "object-storage", "kubernetes", "terraform"]));
    expect(notes).toEqual([]);
    expect(proposeConfig("a minimal django backend").config).toMatchObject({
      backend: { stack: "django", capabilities: { requested: [] } },
    });
    // Django and Gin have no Node parts.
    expect(proposeConfig("a minimal django backend").config.packageManager).toBeUndefined();
  });

  it("says what Praxis does not generate instead of guessing", () => {
    expect(proposeConfig("an online store where customers pay").notes.join(" ")).toContain("does not generate payments");
    expect(proposeConfig("a sveltekit site").notes.join(" ")).toContain("framework is not offered");
  });

  it("pairs a frontend with a Django or Gin backend in one full-stack project", () => {
    const go = proposeConfig("a Go API with a react dashboard");
    expect(go.config).toMatchObject({ shape: "fullstack", backend: { stack: "gin" }, frontend: { framework: expect.any(String) } });
    expect(go.notes.join(" ")).not.toContain("Full-stack projects pair");
    expect(() => validateConfig(go.config)).not.toThrow();
    const django = proposeConfig("a booking website with a react frontend and a django api");
    expect(django.config).toMatchObject({ shape: "fullstack", backend: { stack: "django" } });
    expect(django.config.packageManager).toBeDefined();
    expect(() => validateConfig(django.config)).not.toThrow();
  });

  it("deploys Django and Gin on Render and Railway, and says why Railway needs Node parts", () => {
    const render = proposeConfig("a django api deployed on render");
    expect(render.config.backend).toMatchObject({ stack: "django", deployment: ["render"] });
    expect(() => validateConfig(render.config)).not.toThrow();
    const alone = proposeConfig("a go api deployed on railway");
    expect(alone.config.backend).toMatchObject({ stack: "gin", deployment: [] });
    expect(alone.notes.join(" ")).toContain("Railway's project file (.railway/railway.ts) runs on Node");
    const fullstack = proposeConfig("a go api with a react dashboard deployed on railway and docker");
    expect(fullstack.config).toMatchObject({ shape: "fullstack", backend: { stack: "gin", deployment: ["railway", "docker"] }, frontend: { deployment: ["docker"] } });
    expect(() => validateConfig(fullstack.config)).not.toThrow();
  });

  it("drops hosts that cannot serve the project and says why", () => {
    const { config, notes } = proposeConfig("a REST API deployed on vercel");
    expect(config.shape).toBe("backend");
    expect(deployment(config)).toEqual([]);
    expect(notes.join(" ")).toContain("Vercel hosts frontends");
    const api = proposeConfig("a REST API deployed on netlify");
    expect(deployment(api.config)).toEqual([]);
    expect(api.notes.join(" ")).toContain("Netlify hosts frontends");
  });

  it("deploys a site with a frontend to Netlify when Netlify is named", () => {
    const { config } = proposeConfig("a portfolio site for my photography, hosted on netlify with docker");
    expect(config.shape).not.toBe("backend");
    expect(deployment(config)).toEqual(["netlify", "docker"]);
  });

  it("uses the given name", () => {
    expect(proposeConfig("a blog", { name: "notes" }).config.name).toBe("notes");
  });
});

/**
 * The shape, framework, hosts, package manager and name each come from the
 * description, or from a default whose reason says so (#129).
 */
const TABLE: Array<{
  description: string;
  shape: string;
  framework?: string;
  deploy: string[];
  packageManager?: string | null;
  name: string;
}> = [
  // The exact description from #129.
  { description: "a Next.js frontend deployed on Netlify, pnpm", shape: "frontend", framework: "next", deploy: ["netlify"], packageManager: "pnpm", name: "my-app" },
  // Frontend words, with no backend signal.
  { description: "a front-end in Vue", shape: "frontend", framework: "vue", deploy: [], name: "my-app" },
  { description: "an Astro static site on Vercel", shape: "frontend", framework: "astro", deploy: ["vercel"], name: "my-app" },
  { description: "a website for my bakery", shape: "frontend", framework: "next", deploy: [], name: "bakery" },
  { description: "a landing page, yarn", shape: "frontend", framework: "next", deploy: [], packageManager: "yarn", name: "my-app" },
  { description: "a Next.js frontend with no backend", shape: "frontend", framework: "next", deploy: [], name: "my-app" },
  // A frontend framework on a frontend host, and nothing that needs a server.
  { description: "a Next.js app on Vercel", shape: "frontend", framework: "next", deploy: ["vercel"], name: "my-app" },
  { description: "a React app deployed to Netlify with bun", shape: "frontend", framework: "vite", deploy: ["netlify"], packageManager: "bun", name: "my-app" },
  // Backend words, with no frontend signal.
  { description: "a REST API with Express, deployed on Railway, pnpm", shape: "backend", deploy: ["railway"], packageManager: "pnpm", name: "my-app" },
  { description: "an Express server for Stripe webhooks", shape: "backend", deploy: [], name: "my-app" },
  { description: "a backend with a postgres database and auth", shape: "backend", deploy: [], name: "my-app" },
  // Both, or screens with something that needs a server.
  { description: "a Vue frontend with an API", shape: "fullstack", framework: "vue", deploy: [], name: "my-app" },
  { description: "a Next.js frontend with Clerk auth on Vercel", shape: "fullstack", framework: "next", deploy: ["vercel"], name: "my-app" },
  { description: "a React dashboard backed by a postgres database", shape: "fullstack", framework: "vite", deploy: [], name: "my-app" },
  { description: "a Next.js app on Vercel with redis caching", shape: "fullstack", framework: "next", deploy: ["vercel"], name: "my-app" },
  { description: "a full-stack app", shape: "fullstack", framework: "next", deploy: [], name: "my-app" },
  // Django and Gin: backends with no Node parts.
  { description: "production Go API on Kubernetes", shape: "backend", deploy: [], packageManager: null, name: "my-app" },
  { description: "a minimal django backend called ledger", shape: "backend", deploy: [], packageManager: null, name: "ledger" },
  // Serverless.
  { description: "a serverless notes app", shape: "fullstack", framework: "next", deploy: [], name: "notes" },
  { description: "a Supabase API for a todo list", shape: "backend", deploy: [], name: "my-app" },
  // Names the description gives.
  { description: "an app called Moonlight Notes, built with Next.js and deployed on Vercel", shape: "frontend", framework: "next", deploy: ["vercel"], name: "moonlight-notes" },
  { description: "a Vue app named tidepool with login", shape: "fullstack", framework: "vue", deploy: [], name: "tidepool" },
  { description: "a \"Harbor Lights\" landing page", shape: "frontend", framework: "next", deploy: [], name: "harbor-lights" },
  { description: "a habit tracker app with accounts", shape: "fullstack", framework: "next", deploy: [], name: "habit-tracker" },
  { description: "a booking site for my yoga studio", shape: "fullstack", framework: "next", deploy: [], name: "yoga-studio" },
  // No signal at all: the default, said honestly.
  { description: "something", shape: "fullstack", framework: "next", deploy: [], name: "my-app" },
  { description: "", shape: "fullstack", framework: "next", deploy: [], name: "my-app" },
  { description: "deployed with pnpm", shape: "fullstack", framework: "next", deploy: [], packageManager: "pnpm", name: "my-app" },
];

describe("proposeConfig reads shape, framework, hosts, package manager and name from the description", () => {
  it.each(TABLE)("$description", ({ description, shape, framework, deploy, packageManager, name }) => {
    const { config } = proposeConfig(description);
    expect(config.shape).toBe(shape);
    expect(config.name).toBe(name);
    expect(config.frontend?.framework).toBe(framework);
    expect(deployment(config)).toEqual(deploy);
    if (packageManager === null) expect(config.packageManager).toBeUndefined();
    else expect(config.packageManager).toBe(packageManager ?? "npm");
    expect(config.backend === undefined).toBe(shape === "frontend");
    expect(config.frontend === undefined).toBe(shape === "backend");
  });

  it("explains a frontend by what the description said, not by a default (#129)", () => {
    const why = choiceWhy("a Next.js frontend deployed on Netlify, pnpm", "shape");
    expect(why).toContain("\"frontend\"");
    expect(why).not.toContain("Nothing");
    expect(choiceWhy("a Next.js app on Netlify", "shape")).toContain("Netlify hosts frontends");
  });

  it("says plainly when nothing narrowed the shape down", () => {
    expect(choiceWhy("something", "shape")).toMatch(/^Nothing in the description says whether it has screens, a backend or both/);
    expect(choiceWhy("a Next.js app", "shape")).toContain("nothing said whether they need a backend");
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
    expect(config.shape).toBe("backend");
    expect(deployment(config)).toEqual([]);
    expect(notes.join(" ")).toContain("Vercel hosts frontends");
  });
});
