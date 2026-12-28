import { UI_STYLE_IDS } from "../../src/ui/catalog";
import { describe, expect, it, vi } from "vitest";
import { parseCommand } from "../../src/cli/command";
import { applyAnswers, applyAnswersWithNotices, expandCapabilities, InvalidFlagValueError } from "../../src/cli/answers";
import { NOTICES } from "../../src/config/normalize";
import { QUESTIONS } from "../../src/cli/catalog";
import { formatHelp } from "../../src/cli/help";
import { runCli } from "../../src/cli/run";
import { UsageError } from "../../src/cli/terminal";
import { resolveModules } from "../../src/config/resolver";
import { quickConfig, validateConfig } from "../../src/config/schema";
import { PENDING } from "../../src/config/transition";

describe("answer flags", () => {
  it("has one flag for every builder question, all listed in --help", () => {
    const keys = QUESTIONS.map((question) => question.key).sort();
    expect(keys).toEqual([
      "architecture", "auth", "authOptions", "backend", "cache", "capabilities", "cloud", "database", "deploy",
      "environments", "framework", "infrastructure", "language", "packageManager", "platform", "stack", "styling",
      "type", "ui",
    ]);
    const help = formatHelp();
    for (const question of QUESTIONS) expect(help).toContain(question.flag);
  });

  it("accepts --deploy netlify alone and comma-combined with other targets", () => {
    expect(parseCommand(["site", "--type", "frontend", "--deploy", "netlify"])).toMatchObject({
      mode: "flags",
      answers: { deploy: ["netlify"] },
    });
    const combined = parseCommand(["shop", "--type", "fullstack", "--deploy", "docker,netlify", "--deploy", "render"]);
    expect(combined).toMatchObject({ answers: { deploy: ["docker", "netlify", "render"] } });
    if (combined.kind !== "create") throw new Error("expected a create command");
    const raw = applyAnswers(combined.answers ?? {}, { name: "shop" });
    // Split by what each target hosts; Docker serves both sides.
    expect(raw).toMatchObject({ frontend: { deployment: ["docker", "netlify"] }, backend: { deployment: ["docker", "render"] } });
    const config = validateConfig(raw);
    expect(config.deployment).toEqual(["netlify", "render", "docker"]);
    expect(resolveModules(config)).toEqual(expect.arrayContaining(["deployment.docker", "deployment.netlify", "deployment.render"]));
    // Netlify hosts a frontend: a backend-only project is refused, as with Vercel.
    expect(() => validateConfig(applyAnswers({ type: "backend", deploy: ["netlify"] }, { name: "api" })))
      .toThrow("netlify requires a frontend project");
  });

  it("parses every flag into answers and switches to the no-prompt mode", () => {
    const command = parseCommand([
      "shop", "--type", "fullstack", "--architecture", "server", "--stack", "express", "--language=js", "--framework",
      "vite", "--styling", "tailwind-shadcn", "--ui", "omni", "--database", "postgresql", "--auth", "clerk",
      "--capabilities", "redis-cache", "--deploy", "docker,vercel", "--pm", "pnpm",
    ]);
    expect(command).toMatchObject({
      kind: "create",
      projectName: "shop",
      mode: "flags",
      answers: {
        type: "fullstack",
        architecture: "server",
        stack: "express",
        language: "javascript",
        framework: "vite",
        styling: "tailwind-shadcn",
        ui: "omni",
        database: "postgres",
        auth: "clerk",
        capabilities: ["redis-cache"],
        deploy: ["docker", "vercel"],
        packageManager: "pnpm",
      },
    });
    expect(command).not.toHaveProperty("notices");
    const serverless = parseCommand(["notes", "--architecture", "serverless", "--platform", "supabase", "--auth", "platform", "--environments", "preview"]);
    expect(serverless).toMatchObject({ answers: { architecture: "serverless", platform: "supabase", auth: "platform", environments: ["preview"] } });
  });

  it("accepts the 1.x flags and values with a one-line deprecation notice each", () => {
    const command = parseCommand(["api", "--type", "pro", "--stack", "python-django", "--auth", "self-hosted", "--backend", "express", "--cache", "redis"]);
    expect(command).toMatchObject({
      answers: { type: "pro", stack: "django", auth: "jwt", backend: "express", cache: "redis" },
      notices: [
        "--type pro is deprecated: use --type backend --architecture server --stack django|gin.",
        "--stack python-django is deprecated: use --stack django.",
        "--auth self-hosted is deprecated: use --auth jwt.",
        "--backend is deprecated: use --stack express.",
        "--cache is deprecated: use --capabilities redis-cache.",
      ],
    });
    expect(parseCommand(["api", "--stack", "go-gin"])).toMatchObject({ answers: { stack: "gin" }, notices: ["--stack go-gin is deprecated: use --stack gin."] });
  });

  it("refuses MongoDB and Memcached with the reason and what to use instead", () => {
    expect(() => parseCommand(["api", "--database", "mongo"])).toThrow(/MongoDB is no longer offered in Praxis 2\.0.*--architecture serverless --platform convex/);
    expect(() => parseCommand(["api", "--database", "mongodb"])).toThrow("MongoDB is no longer offered");
    expect(() => parseCommand(["api", "--cache", "memcached"])).toThrow("Memcached is no longer offered in Praxis 2.0: use --capabilities redis-cache");
    expect(() => parseCommand(["api", "--database", "none"])).toThrow("every server backend includes PostgreSQL");
  });

  it("accumulates repeated list flags", () => {
    const command = parseCommand(["api", "--type", "pro", "--capabilities", "kafka", "--capabilities", "search,realtime"]);
    expect(command).toMatchObject({ answers: { type: "pro", capabilities: ["kafka", "search", "realtime"] } });
  });

  it.each([
    [["--framework", "svelte"], "--framework value is unsupported: \"svelte\". Valid values: next, vite, vue, astro, angular"],
    [["--framework", "nxt"], "Did you mean \"next\"?"],
    [["--stack", "rust"], "Valid values: express, django, gin"],
    [["--platform", "firebase"], "Valid values: convex, supabase"],
    [["--deploy", "heroku"], "Valid values: vercel, netlify, railway, render, docker, none"],
    [["--capabilities", "jwt,kafka"], "Valid values: jwt-auth"],
    [["--ui", "apple"], `Valid values: starter, ${UI_STYLE_IDS[0]}`],
    [["--cloud", "digitalocean"], "Valid values: aws, azure, gcp"],
  ])("rejects an unsupported value with the valid values: %j", (args, message) => {
    let error: unknown;
    try {
      parseCommand(["app", ...args]);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(InvalidFlagValueError);
    expect((error as Error).message).toContain(message);
    expect((error as InvalidFlagValueError).validValues.length).toBeGreaterThan(1);
    expect((error as UsageError).exitCode).toBe(2);
  });

  it("suggests the nearest option for a misspelled flag", () => {
    expect(() => parseCommand(["--framwork", "vue"])).toThrow('Unknown option "--framwork". Did you mean "--framework"?');
  });

  it("refuses answer flags with the interactive builder", () => {
    expect(() => parseCommand(["--custom", "--type", "frontend"])).toThrow("cannot be combined with --custom");
  });

  it("keeps --quick and --config modes when answer flags override them", () => {
    expect(parseCommand(["a", "--quick", "--auth", "none"])).toMatchObject({ mode: "quick", answers: { auth: "none" } });
    expect(parseCommand(["--config", "team.json", "--pm", "bun"])).toMatchObject({ mode: "config", answers: { packageManager: "bun" } });
  });

  it("parses --json and --dry-run", () => {
    expect(parseCommand(["a", "--quick", "--json", "--dry-run"])).toMatchObject({ json: true, dryRun: true });
  });

  it("parses the agent subcommands", () => {
    expect(parseCommand(["schema"])).toEqual({ kind: "schema" });
    expect(parseCommand(["mcp"])).toEqual({ kind: "mcp" });
    expect(parseCommand(["options", "--json"])).toEqual({ kind: "options", json: true });
    expect(parseCommand(["propose", "a", "blog", "--name", "notes", "--json"])).toEqual({
      kind: "propose",
      description: "a blog",
      name: "notes",
      json: true,
    });
    expect(() => parseCommand(["propose"])).toThrow("needs a description");
    expect(() => parseCommand(["mcp", "extra"])).toThrow("takes no arguments");
    // A project with one of those names is still possible through create.
    expect(parseCommand(["create", "schema", "--quick"])).toMatchObject({ kind: "create", projectName: "schema" });
  });
});

describe("applyAnswers", () => {
  it("without answers gives the quick defaults, as a schema version 4 configuration", () => {
    const { installDependencies: _install, initializeGit: _git, ...quick } = quickConfig("acme");
    const raw = applyAnswers({}, { name: "acme" });
    expect(raw).toMatchObject({ schemaVersion: 4, name: "acme", shape: "fullstack", packageManager: "npm" });
    expect(validateConfig(raw)).toEqual(quick);
  });

  it("fills every unanswered question with the builder's default for that project", () => {
    expect(applyAnswers({ type: "frontend" }, { name: "site" })).toEqual({
      schemaVersion: 4,
      name: "site",
      shape: "frontend",
      frontend: { framework: "next", language: "typescript", styling: "tailwind-shadcn", ui: { mode: "starter" }, deployment: [] },
      packageManager: "npm",
    });
    expect(applyAnswers({ type: "backend" }, { name: "api" })).toMatchObject({
      backend: {
        architecture: "server",
        stack: "express",
        database: "postgres",
        auth: { provider: "jwt", social: false, fineGrained: false },
        capabilities: { requested: [] },
        infrastructure: { kubernetes: false, terraform: null },
        deployment: [],
      },
    });
    // Django and Gin start from the recommended capabilities and JWT accounts, with no package manager.
    const django = applyAnswers({ type: "backend", stack: "django" }, { name: "api" });
    expect(django).toMatchObject({
      backend: { stack: "django", auth: { provider: "jwt" }, capabilities: { requested: ["redis-cache", "background-jobs", "sentry", "prometheus", "opentelemetry", "nginx"] } },
    });
    expect(django).not.toHaveProperty("packageManager");
    expect(applyAnswers({ architecture: "serverless" }, { name: "notes" })).toMatchObject({
      shape: "fullstack",
      backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" }, environments: ["dev", "prod"] },
      packageManager: "npm",
    });
  });

  it("maps capability lists onto the authentication and infrastructure answers", () => {
    const raw = applyAnswers({ stack: "gin", capabilities: ["jwt-auth", "social-auth", "sentry", "kubernetes", "terraform"], cloud: "aws" }, { name: "api" });
    expect(raw).toMatchObject({
      backend: {
        auth: { provider: "jwt", social: true, fineGrained: false },
        capabilities: { requested: ["sentry"] },
        infrastructure: { kubernetes: true, terraform: "aws" },
      },
    });
    expect(applyAnswers({ type: "backend", stack: "django", auth: "none", authOptions: ["social"], infrastructure: "kubernetes" }, { name: "api" }))
      .toMatchObject({ backend: { auth: { provider: "none", social: true, fineGrained: false }, infrastructure: { kubernetes: true, terraform: null } } });
    expect(() => applyAnswers({ stack: "django", infrastructure: "terraform" }, { name: "api" }))
      .toThrow("Terraform needs a cloud: pass --cloud. Valid values: aws, azure, gcp");
    expect(() => applyAnswers({ stack: "django", cloud: "gcp" }, { name: "api" })).toThrow("--cloud is only used when Terraform is part of the project");
    expect(() => applyAnswers({ stack: "django", auth: "clerk", capabilities: ["jwt-auth"] }, { name: "api" })).toThrow("pass one of them");
  });

  it("defaults Pro to Django with the capabilities the builder pre-ticks", () => {
    const config = validateConfig(applyAnswers({ type: "pro" }, { name: "api" }));
    expect(config).toMatchObject({
      projectType: "pro-backend",
      pro: {
        stack: "python-django",
        requestedCapabilities: ["redis-cache", "background-jobs", "sentry", "prometheus", "opentelemetry", "nginx"],
      },
    });
  });

  it("expands recommended with the Kubernetes extras only when Kubernetes is chosen", () => {
    expect(expandCapabilities(["recommended"])).not.toContain("autoscaling");
    expect(expandCapabilities(["recommended", "kubernetes"])).toEqual(expect.arrayContaining(["autoscaling", "high-availability", "cloud-secrets", "kubernetes"]));
    expect(expandCapabilities(["none"])).toEqual([]);
    expect(() => expandCapabilities(["none", "kafka"])).toThrow("cannot be combined");
  });

  it("lays answers over a base file, and a changed project type drops sections that no longer apply", () => {
    const base = {
      schemaVersion: 3,
      name: "team",
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "vue", styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: { framework: "express", database: "mongo", auth: "none", cache: "redis" },
      deployment: ["docker"],
      packageManager: "pnpm",
    };
    // MongoDB is read and normalised to PostgreSQL, with the notice (F2).
    const { config, notices } = applyAnswersWithNotices({ cache: "none" }, base);
    expect(config).toMatchObject({ backend: { database: "postgres", capabilities: { requested: [] } }, packageManager: "pnpm" });
    expect(notices).toEqual([NOTICES.mongo]);
    expect(applyAnswers({}, base)).toMatchObject({ backend: { capabilities: { requested: ["redis-cache"] } } });
    const frontendOnly = applyAnswers({ type: "frontend" }, base);
    expect(frontendOnly.backend).toBeUndefined();
    expect(frontendOnly).toMatchObject({ frontend: { framework: "vue", deployment: ["docker"] } });
    const pro = applyAnswers({ type: "pro" }, base);
    expect(pro).not.toHaveProperty("frontend");
    // Another backend family starts from its own defaults.
    expect(pro).toMatchObject({ backend: { stack: "django", auth: { provider: "none" } } });
  });

  it("rejects a flag that does not apply to the project type", () => {
    expect(() => applyAnswers({ type: "frontend", database: "postgres" })).toThrow(
      "--database applies to fullstack, backend projects, and this project is frontend",
    );
    expect(() => applyAnswers({ architecture: "serverless", stack: "gin" })).toThrow("--stack applies to server backends, and this one is serverless");
    expect(() => applyAnswers({ stack: "gin", platform: "convex" })).toThrow("--platform applies to serverless backends");
    expect(() => applyAnswers({ type: "pro", framework: "next" })).toThrow("--framework applies to");
    expect(() => applyAnswers({ type: "backend", stack: "gin", packageManager: "pnpm" }, { name: "api" })).toThrow("a gin backend on its own has none");
    expect(() => applyAnswers({ type: "backend", architecture: "serverless", deploy: ["render"] }, { name: "api" }))
      .toThrow("a serverless backend deploys with its platform");
  });

  it("leaves invalid combinations to the validator, which names the rule", () => {
    expect(() => validateConfig(applyAnswers({ type: "frontend", language: "javascript", framework: "angular" }, { name: "x" })))
      .toThrow("Angular templates require TypeScript");
    expect(() => validateConfig(applyAnswers({ type: "pro", capabilities: ["edge-protection"] }, { name: "x" })))
      .toThrow("edge-protection needs Terraform, which needs a cloud: set backend.infrastructure.terraform. Valid values: aws, azure, gcp");
    expect(() => validateConfig(applyAnswers({ architecture: "serverless", capabilities: ["kafka"] }, { name: "x" })))
      .toThrow("kafka is platform-managed on a serverless backend");
    // Every capability composes on Express now; what this build cannot compose is still refused with the module and reason.
    expect(PENDING.some((entry) => entry.module.startsWith("capability.") && entry.on?.includes("express"))).toBe(false);
    expect(() => validateConfig(applyAnswers({ type: "backend", stack: "django", auth: "supabase" }, { name: "x" })))
      .toThrow("auth.supabase (on django) is not available yet in this build");
    expect(() => validateConfig(applyAnswers({ stack: "express", capabilities: ["sentry", "prometheus", "opentelemetry", "elk", "compliance-audit"] }, { name: "x" })))
      .not.toThrow();
  });
});

describe("runCli with answer flags and no terminal", () => {
  it("runs without a terminal when a name is given", async () => {
    const create = vi.fn(async () => undefined);
    await runCli(["site", "--type", "frontend"], { create, interactive: false });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "flags", projectName: "site", answers: { type: "frontend" } }),
      { interactive: false },
    );
  });

  it("needs a project name without a terminal", async () => {
    const create = vi.fn(async () => undefined);
    await expect(runCli(["--type", "frontend"], { create, interactive: false })).rejects.toThrow(
      "Answer flags needs a project name",
    );
  });

  it("with --json never prompts, even in a terminal, and reports errors as one JSON document", async () => {
    const create = vi.fn(async () => undefined);
    const written: string[] = [];
    await expect(
      runCli(["--type", "frontend", "--json"], { create, interactive: true, write: (text) => written.push(text) }),
    ).rejects.toMatchObject({ reported: true, exitCode: 2 });
    expect(create).not.toHaveBeenCalled();
    expect(JSON.parse(written[0])).toMatchObject({ ok: false, error: { code: "usage" } });
  });

  it("reports a bad flag value as JSON with the valid values", async () => {
    const written: string[] = [];
    await expect(
      runCli(["app", "--database", "sqlite", "--json"], { create: vi.fn(), write: (text) => written.push(text) }),
    ).rejects.toMatchObject({ reported: true, exitCode: 2 });
    expect(JSON.parse(written[0])).toEqual({
      ok: false,
      error: {
        code: "invalid_value",
        message: '--database value is unsupported: "sqlite". Valid values: postgres',
        flag: "--database",
        value: "sqlite",
        validValues: ["postgres"],
      },
    });
  });
});
