import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyAnswers } from "../../src/cli/answers";
import { CreateCommand, parseCommand } from "../../src/cli/command";
import { proposeConfig } from "../../src/cli/propose";
import { resolveProCapabilities } from "../../src/config/pro";
import { PraxisConfig, quickConfig, validateConfig } from "../../src/config/schema";
import {
  configToArguments,
  configToCommand,
  describeConfig,
  finishCommand,
  humanNextSteps,
  learnMore,
  wrapCommand,
} from "../../src/workflow/summary";
import { flowSteps } from "../../src/workflow/runCreate";

const flow = (overrides: Record<string, unknown> = {}): PraxisConfig =>
  validateConfig({ ...quickConfig("shop"), ...overrides });

const pro = (requested: string[], cloud?: string): PraxisConfig =>
  validateConfig({
    schemaVersion: 3,
    name: "orders",
    projectType: "pro-backend",
    pro: {
      stack: "go-gin",
      requestedCapabilities: requested,
      resolvedCapabilities: resolveProCapabilities(requested as never),
      ...(cloud ? { cloud } : {}),
    },
  });

/** What the CLI would build from the arguments, as create's flag path does. */
function fromArguments(args: string[]): PraxisConfig {
  const command = parseCommand(args) as CreateCommand;
  return validateConfig({
    ...applyAnswers(command.answers, { name: command.projectName }),
    installDependencies: command.installDependencies,
    initializeGit: command.initializeGit,
  });
}

describe("the plan shown before writing", () => {
  it("describes a Flow project in one row per choice", () => {
    const config = flow({
      projectType: "fullstack",
      frontend: { framework: "vite", styling: "tailwind-shadcn", ui: { mode: "template", style: "omni" } },
      backend: { framework: "express", database: "postgres", auth: "supabase", cache: "redis" },
      deployment: ["vercel", "docker"],
      packageManager: "pnpm",
    });
    expect(describeConfig(config)).toEqual([
      ["Project", "Full-stack, TypeScript"],
      ["Frontend", "Vite (React), Tailwind + shadcn/ui, Omni Vision landing page"],
      ["Backend", "Express, PostgreSQL, Supabase Auth, Redis caching"],
      ["Deploy", "Vercel, Docker"],
      ["Packages", "pnpm"],
    ]);
  });

  it("names Netlify in the plan and in the equivalent command", () => {
    const config = flow({
      projectType: "frontend",
      frontend: { framework: "astro", styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: undefined,
      deployment: ["netlify", "docker"],
    });
    expect(describeConfig(config)).toContainEqual(["Deploy", "Netlify, Docker"]);
    const args = configToArguments(config);
    expect(args.join(" ")).toContain("--deploy netlify,docker");
    expect(fromArguments(args).deployment).toEqual(["netlify", "docker"]);
  });

  it("describes a Pro project with the capabilities it adds", () => {
    expect(describeConfig(pro(["realtime", "terraform"], "gcp"))).toEqual([
      ["Project", "Server backend: Go + Gin"],
      ["Capabilities", expect.stringMatching(/^realtime, terraform \(adds .*redis-cache.*kubernetes.*\)$/)],
      ["Cloud", "GCP"],
    ]);
    expect(describeConfig(pro([]))[1]).toEqual(["Capabilities", "none (the core API only)"]);
  });
});

describe("the same project as answer flags", () => {
  const configs: Array<[string, PraxisConfig]> = [
    ["quick", flow()],
    ["frontend with a hero", flow({ projectType: "frontend", backend: undefined, frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "template", style: "omni" } } })],
    ["backend, no install or git", { ...flow({ projectType: "backend", frontend: undefined, language: "javascript", deployment: ["railway"], packageManager: "bun" }), installDependencies: false, initializeGit: false }],
    ["full-stack, every service", flow({ backend: { framework: "express", database: "postgres", auth: "clerk", cache: "redis" }, deployment: ["vercel", "render", "docker"], packageManager: "yarn" })],
    ["Pro with Terraform", pro(["jwt-auth", "terraform"], "aws")],
    ["Pro with nothing", pro([])],
    ["Convex backend", validateConfig({ schemaVersion: 4, name: "shop", shape: "backend", packageManager: "npm", backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } } })],
    ["Supabase full-stack with a preview environment", validateConfig({
      schemaVersion: 4, name: "shop", shape: "fullstack", packageManager: "pnpm",
      backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" }, environments: ["dev", "prod", "preview"] },
      frontend: { framework: "vue", deployment: ["netlify"] },
    })],
  ];

  it.each(configs)("creates the identical configuration: %s", (_name, config) => {
    const strip = ({ schemaVersion: _version, ...rest }: PraxisConfig) => rest;
    expect(strip(fromArguments(configToArguments(config)))).toEqual(
      strip({ ...config, installDependencies: config.installDependencies ?? true, initializeGit: config.initializeGit ?? true }),
    );
  });

  // Express backends with more than Redis once lost everything but redis-cache here.
  const express = (backend: Record<string, unknown>): PraxisConfig => validateConfig({
    schemaVersion: 4, name: "shop", shape: "backend", packageManager: "npm",
    backend: { architecture: "server", stack: "express", database: "postgres", auth: { provider: "jwt" }, ...backend },
  });
  const beyondRedis: Array<[string, Record<string, unknown>]> = [
    ["capabilities", { capabilities: { requested: ["background-jobs", "sentry"] } }],
    ["social sign-in and permissions", { auth: { provider: "jwt", social: true, fineGrained: true } }],
    ["social sign-in without accounts", { auth: { provider: "none", social: true } }],
    ["Kubernetes", { capabilities: { requested: ["autoscaling"] }, infrastructure: { kubernetes: true, terraform: null } }],
    ["Terraform", { infrastructure: { kubernetes: false, terraform: "gcp" } }],
    ["Kubernetes and Terraform", { infrastructure: { kubernetes: true, terraform: "azure" } }],
    ["a capability that needs Terraform", { capabilities: { requested: ["edge-protection"] }, infrastructure: { kubernetes: false, terraform: "aws" } }],
  ];

  it.each(beyondRedis)("keeps an Express backend's %s", (_name, backend) => {
    const config = express(backend);
    const rebuilt = fromArguments(configToArguments(config));
    expect(rebuilt).toEqual({ ...config, installDependencies: true, initializeGit: true });
  });

  it.each([
    "an api with background jobs, sentry and google login on kubernetes",
    "a booking site for my yoga studio where clients log in",
    "a django api with roles, file uploads and search on google cloud with terraform",
    "a go api with login and realtime chat",
    "a convex app with a next.js frontend and scheduled emails",
  ])("builds what propose proposed: %s", (description) => {
    const config = validateConfig(proposeConfig(description).config);
    expect(fromArguments(configToArguments(config))).toEqual({ ...config, installDependencies: true, initializeGit: true });
  });

  it("lists an Express backend's capabilities in the create summary", () => {
    const rows = describeConfig(express({
      auth: { provider: "jwt", social: true },
      capabilities: { requested: ["background-jobs", "sentry"] },
      infrastructure: { kubernetes: false, terraform: "gcp" },
    }));
    expect(rows).toContainEqual(["Backend", "Express, PostgreSQL, JWT auth, social sign-in"]);
    expect(rows).toContainEqual(["Capabilities", expect.stringMatching(/^background-jobs, sentry, terraform \(adds redis-cache, .*kubernetes.*\)$/)]);
    expect(rows).toContainEqual(["Cloud", "GCP"]);
  });

  it("quotes nothing it does not need to, and wraps into shell lines that keep each flag with its value", () => {
    const command = configToCommand(configs[3][1]);
    expect(command).toBe(
      "npx praxiflow shop --type fullstack --language typescript --framework next --ui starter " +
        "--database postgres --auth clerk --capabilities redis-cache --deploy vercel,render,docker --pm yarn",
    );
    const lines = wrapCommand(command, 60);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(60);
    expect(lines.slice(0, -1).every((line) => line.endsWith(" \\"))).toBe(true);
    expect(lines.slice(1).every((line) => line.startsWith("  --"))).toBe(true);
    expect(lines.map((line) => line.replace(/ \\$/, "").trim()).join(" ")).toBe(command);
  });
});

describe("next steps", () => {
  const destination = path.resolve("/work/shop");
  const cwd = path.resolve("/work");
  const everything = () => true;

  it("are the --json next steps, with the local services placed before the first command that needs them", () => {
    const config = flow({ backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "redis" } });
    const steps = humanNextSteps(config, destination, cwd, everything);
    const commands = steps.filter((step) => !step.startsWith("#"));
    expect(commands[0]).toBe("cd shop");
    // Every --json step is there, in the same order.
    const json = flowSteps(config as never, destination, everything);
    expect(steps.filter((step) => json.includes(step))).toEqual(json);
    // PostgreSQL and Redis from the project's docker-compose.yml, before the migrations need them.
    const services = steps.indexOf("docker compose up -d --wait postgres redis");
    const migrate = steps.findIndex((step) => step.includes("run migrate"));
    expect(services).toBeGreaterThan(0);
    expect(migrate).toBeGreaterThan(services);
    expect(steps.some((step) => step.includes("db:migrate"))).toBe(false);
    expect(steps.at(-1)).toBe("npm run dev");
  });

  // The MongoDB replica-set steps went with MongoDB (F2).
  it("add nothing for a frontend", () => {
    const site = humanNextSteps(flow({ projectType: "frontend", backend: undefined }), destination, cwd, everything);
    expect(site.some((step) => step.startsWith("docker"))).toBe(false);
  });

  it("start a serverless backend with its env file and dev, without Compose or migrations", () => {
    const supabase = validateConfig({
      schemaVersion: 4, name: "shop", shape: "fullstack", packageManager: "npm",
      backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" } },
      frontend: { framework: "next", deployment: [] },
    });
    expect(humanNextSteps(supabase, destination, cwd, everything)).toEqual([
      "cd shop",
      "cp frontend/.env.example frontend/.env",
      "cp supabase/.env.example supabase/.env.development.local",
      "# fill in every value supabase/.env.development.local lists (the file says how to mint each)",
      "npm install",
      "# dev runs supabase start, which needs Docker running",
      "npm run dev",
    ]);
    const convex = validateConfig({
      schemaVersion: 4, name: "shop", shape: "backend", packageManager: "bun",
      backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } },
    });
    const steps = humanNextSteps({ ...convex, installDependencies: true }, destination, cwd, everything);
    expect(steps).toContain("cp .env.example .env.development.local");
    expect(steps).toContain("bun run dev");
    expect(steps.at(-1)).toBe("# then, in a second terminal: bun run env:push:dev");
    expect(steps.some((step) => /docker compose|migrate/.test(step))).toBe(false);
    expect(describeConfig(convex)).toContainEqual(["Backend", "Convex (serverless), platform auth, no capabilities, environments dev, prod"]);
  });

  it("keep Pro's own steps", () => {
    expect(humanNextSteps({ ...pro(["redis-cache"]), installDependencies: true }, path.resolve("/work/orders"), cwd)).toEqual([
      "cd orders",
      "docker compose up -d --wait postgres redis",
      "docker compose run --rm migrate",
      "go run ./cmd/api",
    ]);
  });

  it("point to the project's own docs and the day-two commands", () => {
    const rows = learnMore(flow(), destination, cwd);
    expect(rows.map(([label]) => label)).toEqual(["shop/README.md", "shop/AGENTS.md", "praxiflow add", "praxiflow doctor", "Docs"]);
  });

  it("finish an interrupted setup from the current folder", () => {
    const steps = [{ command: "npm", args: ["install"] }, { command: "git", args: ["init"] }];
    expect(finishCommand(destination, steps, cwd)).toBe("cd shop && npm install && git init");
    expect(finishCommand(path.resolve("/elsewhere/my app"), steps.slice(0, 1), cwd)).toBe(`cd '${path.resolve("/elsewhere/my app")}' && npm install`);
  });
});
