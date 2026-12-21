import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyAnswers } from "../../src/cli/answers";
import { CreateCommand, parseCommand } from "../../src/cli/command";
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
      frontend: { framework: "vite", styling: "tailwind-shadcn", ui: { mode: "template", style: "ora" } },
      backend: { framework: "express", database: "mongo", auth: "supabase", cache: "redis" },
      deployment: ["vercel", "docker"],
      packageManager: "pnpm",
    });
    expect(describeConfig(config)).toEqual([
      ["Project", "Full-stack, TypeScript"],
      ["Frontend", "Vite (React), Tailwind + shadcn/ui, Ora landing page"],
      ["Backend", "Express, MongoDB, Supabase Auth, Redis cache"],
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
      ["Project", "Production backend (Pro): Go + Gin"],
      ["Capabilities", expect.stringMatching(/^realtime, terraform \(adds .*redis-cache.*kubernetes.*\)$/)],
      ["Cloud", "GCP"],
    ]);
    expect(describeConfig(pro([]))[1]).toEqual(["Capabilities", "none (the core API only)"]);
  });
});

describe("the same project as answer flags", () => {
  const configs: Array<[string, PraxisConfig]> = [
    ["quick", flow()],
    ["frontend with a hero", flow({ projectType: "frontend", backend: undefined, frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "template", style: "sayso" } } })],
    ["backend, no install or git", { ...flow({ projectType: "backend", frontend: undefined, language: "javascript", deployment: ["railway"], packageManager: "bun" }), installDependencies: false, initializeGit: false }],
    ["full-stack, every service", flow({ backend: { framework: "express", database: "mongo", auth: "clerk", cache: "memcached" }, deployment: ["vercel", "render", "docker"], packageManager: "yarn" })],
    ["Pro with Terraform", pro(["jwt-auth", "terraform"], "aws")],
    ["Pro with nothing", pro([])],
  ];

  it.each(configs)("creates the identical configuration: %s", (_name, config) => {
    const strip = ({ schemaVersion: _version, ...rest }: PraxisConfig) => rest;
    expect(strip(fromArguments(configToArguments(config)))).toEqual(
      strip({ ...config, installDependencies: config.installDependencies ?? true, initializeGit: config.initializeGit ?? true }),
    );
  });

  it("quotes nothing it does not need to, and wraps into shell lines that keep each flag with its value", () => {
    const command = configToCommand(configs[3][1]);
    expect(command).toBe(
      "npx praxiflow shop --type fullstack --language typescript --framework next --ui starter " +
        "--database mongo --auth clerk --cache memcached --deploy vercel,render,docker --pm yarn",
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
    const docker = steps.indexOf("docker run -d --name shop-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=app -p 5432:5432 postgres:17");
    const redis = steps.indexOf("docker run -d --name shop-redis -p 6379:6379 redis:7-alpine");
    const migrate = steps.findIndex((step) => step.includes("db:migrate"));
    expect(docker).toBeGreaterThan(0);
    expect(redis).toBeGreaterThan(docker);
    expect(migrate).toBeGreaterThan(redis);
    expect(steps.at(-1)).toBe("npm run dev");
  });

  it("set up a MongoDB replica set, and add nothing for a frontend", () => {
    const mongo = humanNextSteps(flow({ projectType: "backend", frontend: undefined, backend: { framework: "express", database: "mongo", auth: "none", cache: "none" } }), destination, cwd, everything);
    expect(mongo).toContain('docker exec shop-mongo mongosh --quiet --eval "rs.initiate()"');
    const site = humanNextSteps(flow({ projectType: "frontend", backend: undefined }), destination, cwd, everything);
    expect(site.some((step) => step.startsWith("docker"))).toBe(false);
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
