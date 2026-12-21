import { describe, expect, it, vi } from "vitest";
import { parseCommand } from "../../src/cli/command";
import { applyAnswers, expandCapabilities, InvalidFlagValueError } from "../../src/cli/answers";
import { QUESTIONS } from "../../src/cli/catalog";
import { formatHelp } from "../../src/cli/help";
import { runCli } from "../../src/cli/run";
import { UsageError } from "../../src/cli/terminal";
import { resolveModules } from "../../src/config/resolver";
import { quickConfig, validateConfig } from "../../src/config/schema";

describe("answer flags", () => {
  it("has one flag for every builder question, all listed in --help", () => {
    const keys = QUESTIONS.map((question) => question.key).sort();
    expect(keys).toEqual([
      "auth", "backend", "cache", "capabilities", "cloud", "database", "deploy", "framework",
      "language", "packageManager", "stack", "styling", "type", "ui",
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
    const config = validateConfig(applyAnswers(combined.answers ?? {}, { name: "shop" }));
    expect(config.deployment).toEqual(["docker", "netlify", "render"]);
    expect(resolveModules(config)).toEqual(expect.arrayContaining(["deployment.docker", "deployment.netlify", "deployment.render"]));
    // Netlify hosts a frontend: a backend-only project is refused, as with Vercel.
    const backend = validateConfig(applyAnswers({ type: "backend", deploy: ["netlify"] }, { name: "api" }));
    expect(() => resolveModules(backend)).toThrow("netlify requires a frontend project");
  });

  it("parses every flag into answers and switches to the no-prompt mode", () => {
    const command = parseCommand([
      "shop", "--type", "fullstack", "--language=js", "--framework", "vite", "--styling", "tailwind-shadcn",
      "--ui", "quanta", "--backend", "express", "--database", "mongodb", "--auth", "clerk", "--cache",
      "redis", "--deploy", "docker,vercel", "--pm", "pnpm",
    ]);
    expect(command).toMatchObject({
      kind: "create",
      projectName: "shop",
      mode: "flags",
      answers: {
        type: "fullstack",
        language: "javascript",
        framework: "vite",
        styling: "tailwind-shadcn",
        ui: "quanta",
        backend: "express",
        database: "mongo",
        auth: "clerk",
        cache: "redis",
        deploy: ["docker", "vercel"],
        packageManager: "pnpm",
      },
    });
  });

  it("accumulates repeated list flags", () => {
    const command = parseCommand(["api", "--type", "pro", "--capabilities", "kafka", "--capabilities", "search,realtime"]);
    expect(command).toMatchObject({ answers: { type: "pro", capabilities: ["kafka", "search", "realtime"] } });
  });

  it.each([
    [["--framework", "svelte"], "--framework value is unsupported: \"svelte\". Valid values: next, vite, vue, astro, angular"],
    [["--framework", "nxt"], "Did you mean \"next\"?"],
    [["--database", "sqlite"], "Valid values: postgres, mongo, none"],
    [["--deploy", "heroku"], "Valid values: vercel, netlify, railway, render, docker, none"],
    [["--capabilities", "jwt,kafka"], "Valid values: jwt-auth"],
    [["--ui", "apple"], "Valid values: starter, alpina"],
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
    expect(parseCommand(["a", "--quick", "--database", "none"])).toMatchObject({ mode: "quick", answers: { database: "none" } });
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
  it("without answers gives the quick defaults", () => {
    const { installDependencies: _install, initializeGit: _git, ...quick } = quickConfig("acme");
    expect(applyAnswers({}, { name: "acme" })).toEqual({ ...quick, schemaVersion: 3 });
  });

  it("fills every unanswered question with the builder's default for that project type", () => {
    expect(applyAnswers({ type: "frontend" }, { name: "site" })).toEqual({
      schemaVersion: 3,
      name: "site",
      projectType: "frontend",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
      deployment: [],
      packageManager: "npm",
    });
    expect(applyAnswers({ type: "backend", database: "none" }, { name: "api" })).toMatchObject({
      backend: { framework: "express", database: "none", auth: "none", cache: "none" },
    });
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
    expect(applyAnswers({ cache: "none" }, base)).toMatchObject({ backend: { database: "mongo", cache: "none" }, packageManager: "pnpm" });
    const frontendOnly = applyAnswers({ type: "frontend" }, base);
    expect(frontendOnly.backend).toBeUndefined();
    expect(frontendOnly).toMatchObject({ frontend: { framework: "vue" }, deployment: ["docker"] });
    expect(applyAnswers({ type: "pro" }, base)).not.toHaveProperty("frontend");
  });

  it("rejects a flag that does not apply to the project type", () => {
    expect(() => applyAnswers({ type: "frontend", database: "postgres" })).toThrow(
      "--database applies to fullstack, backend projects, and this project type is frontend",
    );
    expect(() => applyAnswers({ stack: "go-gin" })).toThrow("--stack applies to pro projects");
    expect(() => applyAnswers({ type: "pro", framework: "next" })).toThrow("--framework applies to");
  });

  it("leaves invalid combinations to the validator, which names the rule", () => {
    expect(() => validateConfig(applyAnswers({ type: "frontend", language: "javascript", framework: "angular" }, { name: "x" })))
      .toThrow("Angular templates require TypeScript");
    expect(() => validateConfig(applyAnswers({ type: "pro", capabilities: ["terraform"] }, { name: "x" })))
      .toThrow("cloud is required when Terraform is selected: nothing. Valid values: aws, azure, gcp");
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
        message: '--database value is unsupported: "sqlite". Valid values: postgres, mongo, none',
        flag: "--database",
        value: "sqlite",
        validValues: ["postgres", "mongo", "none"],
      },
    });
  });
});
