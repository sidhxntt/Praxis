import * as p from "@clack/prompts";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Reporter } from "../../src/workflow/reporter";
import { quickConfig } from "../../src/config/schema";
import { runCreate } from "../../src/workflow/runCreate";
import { resolveUiStyle } from "../../src/ui/resolveUi";
import { generateProject } from "../../src/generator/generate";

vi.mock("@clack/prompts", () => ({
  intro: vi.fn(),
  outro: vi.fn(),
  note: vi.fn(),
  cancel: vi.fn(),
  isCancel: vi.fn(() => false),
  text: vi.fn(),
  select: vi.fn(),
  multiselect: vi.fn(),
  confirm: vi.fn(),
  spinner: vi.fn(() => ({ start: vi.fn(), stop: vi.fn() })),
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../../src/workflow/welcome", () => ({
  showWelcome: vi.fn(async () => undefined),
}));
vi.mock("../../src/generator/generate", () => ({
  generateProject: vi.fn(async () => "/tmp/acme"),
}));
vi.mock("../../src/ui/resolveUi", () => ({
  resolveUiStyle: vi.fn(async () => "ora"),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("runCreate", () => {
  it("shows the approved splash before resolving config or prompting for a name", async () => {
    const events: string[] = [];
    const config = quickConfig("acme");

    await runCreate(
      {
        kind: "create",
        projectName: undefined,
        mode: "custom",
        configPath: undefined,
        installDependencies: true,
        initializeGit: true,
      },
      { interactive: true },
      {
        showSplash: vi.fn(async (message) => {
          events.push(`splash:${message}`);
        }),
        resolveConfig: vi.fn(async () => {
          events.push("resolve");
          return config;
        }),
        generate: vi.fn(async () => "/tmp/acme"),
      },
    );

    expect(events).toEqual([
      "splash:Welcome to Praxis ⚡️🚀",
      "resolve",
    ]);
  });

  it("prompts for cache after authentication in the custom backend flow", async () => {
    vi.mocked(p.text).mockResolvedValue("acme" as never);
    vi.mocked(p.select)
      .mockResolvedValueOnce("fullstack" as never)
      .mockResolvedValueOnce("typescript" as never)
      .mockResolvedValueOnce("next" as never)
      .mockResolvedValueOnce("starter" as never)
      .mockResolvedValueOnce("postgres" as never)
      .mockResolvedValueOnce("self-hosted" as never)
      .mockResolvedValueOnce("redis" as never)
      .mockResolvedValueOnce("npm" as never);
    vi.mocked(p.multiselect).mockResolvedValue([] as never);
    vi.mocked(p.confirm)
      .mockResolvedValueOnce(false as never)
      .mockResolvedValueOnce(false as never);

    await runCreate({
      kind: "create",
      projectName: undefined,
      mode: "custom",
      configPath: undefined,
      installDependencies: true,
      initializeGit: true,
    });

    expect(vi.mocked(p.select).mock.calls.map(([options]) => options.message))
      .toEqual([
        "Project type",
        "Language",
        "Frontend framework",
        "Use a landing page template?",
        "Database",
        "Authentication",
        "Cache",
        "Package manager",
      ]);
  });

  it("offers all frameworks and resolves a visual template immediately after framework", async () => {
    vi.mocked(p.text).mockResolvedValue("acme" as never);
    vi.mocked(p.select)
      .mockResolvedValueOnce("frontend" as never)
      .mockResolvedValueOnce("javascript" as never)
      .mockResolvedValueOnce("vite" as never)
      .mockResolvedValueOnce("template" as never)
      .mockResolvedValueOnce("npm" as never);
    vi.mocked(p.multiselect).mockResolvedValue([] as never);
    vi.mocked(p.confirm)
      .mockResolvedValueOnce(false as never)
      .mockResolvedValueOnce(false as never);

    await runCreate({
      kind: "create",
      projectName: undefined,
      mode: "custom",
      configPath: undefined,
      installDependencies: true,
      initializeGit: true,
    });

    const frameworkPrompt = vi.mocked(p.select).mock.calls[2][0];
    expect(frameworkPrompt.options).toEqual([
      { value: "next", label: "Next.js" },
      { value: "vite", label: "Vite (React)" },
      { value: "vue", label: "Vue" },
      { value: "astro", label: "Astro" },
      { value: "angular", label: "Angular (TypeScript only)" },
    ]);
    expect(resolveUiStyle).toHaveBeenCalledOnce();
    expect(vi.mocked(generateProject).mock.calls.at(-1)?.[0]).toMatchObject({
      language: "javascript",
      frontend: { framework: "vite", ui: { mode: "template", style: "ora" } },
    });
  });

  it("skips the template prompt for frameworks that are not React", async () => {
    vi.mocked(p.text).mockResolvedValue("acme" as never);
    vi.mocked(p.select)
      .mockResolvedValueOnce("frontend" as never)
      .mockResolvedValueOnce("javascript" as never)
      .mockResolvedValueOnce("vue" as never)
      .mockResolvedValueOnce("npm" as never);
    vi.mocked(p.multiselect).mockResolvedValue([] as never);
    vi.mocked(p.confirm)
      .mockResolvedValueOnce(false as never)
      .mockResolvedValueOnce(false as never);

    await runCreate({
      kind: "create",
      projectName: undefined,
      mode: "custom",
      configPath: undefined,
      installDependencies: true,
      initializeGit: true,
    });

    expect(vi.mocked(p.select).mock.calls.map(([options]) => options.message))
      .not.toContain("Use a landing page template?");
    expect(resolveUiStyle).not.toHaveBeenCalled();
    expect(vi.mocked(generateProject).mock.calls.at(-1)?.[0]).toMatchObject({
      frontend: { framework: "vue", ui: { mode: "starter" } },
    });
  });

  it("explains Angular's constraint and can continue by switching to TypeScript", async () => {
    vi.mocked(p.text).mockResolvedValue("angular-app" as never);
    vi.mocked(p.select)
      .mockResolvedValueOnce("frontend" as never)
      .mockResolvedValueOnce("javascript" as never)
      .mockResolvedValueOnce("angular" as never)
      .mockResolvedValueOnce("typescript" as never)
      .mockResolvedValueOnce("npm" as never);
    vi.mocked(p.multiselect).mockResolvedValue([] as never);
    vi.mocked(p.confirm)
      .mockResolvedValueOnce(false as never)
      .mockResolvedValueOnce(false as never);

    await runCreate({
      kind: "create",
      projectName: undefined,
      mode: "custom",
      configPath: undefined,
      installDependencies: true,
      initializeGit: true,
    });

    expect(vi.mocked(p.select).mock.calls[3][0]).toMatchObject({
      message: "Angular requires TypeScript",
      options: [
        { value: "typescript", label: "Continue with TypeScript" },
        { value: "reselect", label: "Choose another framework" },
      ],
    });
    expect(vi.mocked(generateProject).mock.calls.at(-1)?.[0]).toMatchObject({
      language: "typescript",
      frontend: { framework: "angular", ui: { mode: "starter" } },
    });
  });

  it("skips framework and template prompts for backend-only projects", async () => {
    vi.mocked(p.text).mockResolvedValue("api" as never);
    vi.mocked(p.select)
      .mockResolvedValueOnce("backend" as never)
      .mockResolvedValueOnce("typescript" as never)
      .mockResolvedValueOnce("postgres" as never)
      .mockResolvedValueOnce("none" as never)
      .mockResolvedValueOnce("none" as never)
      .mockResolvedValueOnce("npm" as never);
    vi.mocked(p.multiselect).mockResolvedValue([] as never);
    vi.mocked(p.confirm)
      .mockResolvedValueOnce(false as never)
      .mockResolvedValueOnce(false as never);

    await runCreate({
      kind: "create",
      projectName: undefined,
      mode: "custom",
      configPath: undefined,
      installDependencies: true,
      initializeGit: true,
    });

    expect(vi.mocked(p.select).mock.calls.map(([options]) => options.message))
      .toEqual([
        "Project type",
        "Language",
        "Database",
        "Authentication",
        "Cache",
        "Package manager",
      ]);
    expect(resolveUiStyle).not.toHaveBeenCalled();
  });

  it("runs the Pro stack and capability flow with conditional cloud selection", async () => {
    vi.mocked(p.text).mockResolvedValue("acme-api" as never);
    vi.mocked(p.select)
      .mockResolvedValueOnce("pro-backend" as never)
      .mockResolvedValueOnce("go-gin" as never)
      .mockResolvedValueOnce("aws" as never);
    vi.mocked(p.multiselect)
      .mockResolvedValueOnce(["jwt-auth"] as never)
      .mockResolvedValueOnce(["redis-cache"] as never)
      .mockResolvedValueOnce(["sentry"] as never)
      .mockResolvedValueOnce(["terraform"] as never)
      .mockResolvedValueOnce(["disaster-recovery"] as never);
    vi.mocked(p.confirm)
      .mockResolvedValueOnce(false as never)
      .mockResolvedValueOnce(false as never);

    await runCreate({
      kind: "create",
      projectName: undefined,
      mode: "custom",
      configPath: undefined,
      installDependencies: true,
      initializeGit: true,
    });

    expect(vi.mocked(p.select).mock.calls.map(([options]) => options.message))
      .toEqual(["Project type", "Backend stack", "Terraform cloud"]);
    expect(vi.mocked(p.multiselect).mock.calls.map(([options]) => options.message))
      .toEqual([
        "Authentication and access",
        "Application services",
        "Observability and operations",
        "Deployment and reliability",
        "Cloud reliability",
      ]);
    const deployment = vi.mocked(p.multiselect).mock.calls[3][0];
    expect(deployment.options.map((option) => option.value))
      .toEqual(["nginx", "kubernetes", "terraform"]);
    expect(vi.mocked(generateProject).mock.calls.at(-1)?.[0]).toMatchObject({
      pro: { requestedCapabilities: ["jwt-auth", "redis-cache", "sentry", "terraform", "disaster-recovery"], cloud: "aws" },
    });
  });

  it("offers Kubernetes reliability only after Kubernetes is chosen, pre-ticked", async () => {
    vi.mocked(p.text).mockResolvedValue("acme-api" as never);
    vi.mocked(p.select)
      .mockResolvedValueOnce("pro-backend" as never)
      .mockResolvedValueOnce("python-django" as never);
    vi.mocked(p.multiselect)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce(["kubernetes"] as never)
      .mockResolvedValueOnce(["autoscaling", "high-availability", "cloud-secrets"] as never);
    vi.mocked(p.confirm)
      .mockResolvedValueOnce(false as never)
      .mockResolvedValueOnce(false as never);

    await runCreate({
      kind: "create",
      projectName: undefined,
      mode: "custom",
      configPath: undefined,
      installDependencies: true,
    });

    const reliability = vi.mocked(p.multiselect).mock.calls[4][0];
    expect(reliability.message).toBe("Kubernetes reliability");
    expect(reliability.initialValues).toEqual(["autoscaling", "high-availability", "cloud-secrets"]);
    expect(vi.mocked(p.select).mock.calls.map(([options]) => options.message))
      .toEqual(["Project type", "Backend stack"]);
  });

  it("asks no reliability follow-up when neither Kubernetes nor Terraform is chosen", async () => {
    vi.mocked(p.text).mockResolvedValue("acme-api" as never);
    vi.mocked(p.select)
      .mockResolvedValueOnce("pro-backend" as never)
      .mockResolvedValueOnce("go-gin" as never);
    vi.mocked(p.multiselect)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce(["nginx"] as never);
    vi.mocked(p.confirm)
      .mockResolvedValueOnce(false as never)
      .mockResolvedValueOnce(false as never);

    await runCreate({
      kind: "create",
      projectName: undefined,
      mode: "custom",
      configPath: undefined,
      installDependencies: true,
    });

    expect(vi.mocked(p.multiselect)).toHaveBeenCalledTimes(4);
  });
});

describe("runCreate outside an interactive terminal", () => {
  const roots: string[] = [];
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  async function tempRoot(): Promise<string> {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-run-create-"));
    roots.push(root);
    return root;
  }

  function recorder(): Reporter & { lines: string[] } {
    const lines: string[] = [];
    const push = (kind: string) => (message: string) => { lines.push(`${kind}:${message}`); };
    return {
      lines,
      intro: push("intro"),
      start: push("start"),
      stop: push("stop"),
      info: push("info"),
      warn: push("warn"),
      error: push("error"),
      note: (body, title) => lines.push(`note:${title}:${body}`),
      outro: push("outro"),
    };
  }

  const base = {
    kind: "create" as const,
    projectName: undefined,
    configPath: undefined,
    installDependencies: true,
    initializeGit: true,
  };

  it("skips the splash for --config even at a terminal, and applies run-time flags", async () => {
    const root = await tempRoot();
    const file = path.join(root, "team.json");
    await writeFile(file, JSON.stringify({ ...quickConfig("acme"), installDependencies: false }));
    const showSplash = vi.fn(async () => undefined);
    const generate = vi.fn(async () => path.join(root, "acme"));
    const reporter = recorder();

    await runCreate(
      { ...base, mode: "config", configPath: file, initializeGit: false },
      { interactive: true },
      { showSplash, generate, reporter, cwd: root },
    );

    expect(showSplash).not.toHaveBeenCalled();
    expect(generate.mock.calls[0][0]).toMatchObject({
      name: "acme",
      installDependencies: true,
      initializeGit: false,
    });
    expect(generate.mock.calls[0][1]).toMatchObject({ cwd: root, outDir: undefined });
    expect(reporter.lines.some((line) => line.startsWith("warn:Ignored \"installDependencies\""))).toBe(true);
  });

  it("uses a plain reporter without ANSI codes when not interactive", async () => {
    const root = await tempRoot();
    const out: string[] = [];
    const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      out.push(String(chunk));
      return true;
    });
    try {
      await runCreate(
        { ...base, mode: "quick", projectName: "acme" },
        { interactive: false },
        { generate: vi.fn(async () => path.join(root, "acme")), cwd: root },
      );
    } finally {
      write.mockRestore();
    }
    const text = out.join("");
    expect(text).toContain("Generating acme...");
    expect(text).toContain("Next steps:");
    // eslint-disable-next-line no-control-regex
    expect(text).not.toMatch(/\u001b\[/);
    expect(p.spinner).not.toHaveBeenCalled();
  });

  it("rejects a quick-mode name that npm would refuse, with a suggestion", async () => {
    const root = await tempRoot();
    const generate = vi.fn();
    await expect(runCreate(
      { ...base, mode: "quick", projectName: "My_App.v2" },
      { interactive: false },
      { generate, reporter: recorder(), cwd: root },
    )).rejects.toThrow(/npm package name: it must be lowercase[\s\S]*Try "my-app-v2"/);
    expect(generate).not.toHaveBeenCalled();
  });

  it("refuses to run inside a generated project unless --out is given", async () => {
    const root = await tempRoot();
    await writeFile(path.join(root, "praxis.config.json"), "{}");
    const resolveConfig = vi.fn();
    await expect(runCreate(
      { ...base, mode: "custom" },
      { interactive: true },
      { resolveConfig, reporter: recorder(), cwd: root, showSplash: vi.fn(async () => undefined) },
    )).rejects.toThrow(/already a Praxis project[\s\S]*--out/);
    expect(resolveConfig).not.toHaveBeenCalled();
  });

  it("checks --out before the first question", async () => {
    const root = await tempRoot();
    await mkdir(path.join(root, "taken"));
    const resolveConfig = vi.fn();
    await expect(runCreate(
      { ...base, mode: "custom", outDir: "taken" },
      { interactive: true },
      { resolveConfig, reporter: recorder(), cwd: root, showSplash: vi.fn(async () => undefined) },
    )).rejects.toThrow("--out taken already exists");
    expect(resolveConfig).not.toHaveBeenCalled();
  });
});

describe("project name prompt", () => {
  it("validates the name and the destination where the name is typed", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-name-"));
    await mkdir(path.join(root, "taken"));
    try {
      vi.mocked(p.text).mockResolvedValue("acme" as never);
      vi.mocked(p.select)
        .mockResolvedValueOnce("frontend" as never)
        .mockResolvedValueOnce("typescript" as never)
        .mockResolvedValueOnce("vue" as never)
        .mockResolvedValueOnce("npm" as never);
      vi.mocked(p.multiselect).mockResolvedValue([] as never);
      vi.mocked(p.confirm).mockResolvedValue(false as never);

      await runCreate(
        { kind: "create", mode: "custom", installDependencies: true, initializeGit: true },
        { interactive: true },
        { cwd: root },
      );

      const validate = vi.mocked(p.text).mock.calls[0][0].validate!;
      expect(validate("my app")).toContain("name must be a safe directory name");
      expect(validate("taken")).toContain("A folder named taken already exists here");
      expect(validate("")).toBe("Project name is required");
      expect(validate(undefined as never)).toBe("Project name is required");
      expect(validate("acme")).toBeUndefined();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("asks again, with a suggestion, when the project type rules out the name", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-name-"));
    try {
      vi.mocked(p.text)
        .mockResolvedValueOnce("My_App" as never)
        .mockResolvedValueOnce("my-app" as never);
      vi.mocked(p.select)
        .mockResolvedValueOnce("frontend" as never)
        .mockResolvedValueOnce("typescript" as never)
        .mockResolvedValueOnce("vue" as never)
        .mockResolvedValueOnce("npm" as never);
      vi.mocked(p.multiselect).mockResolvedValue([] as never);
      vi.mocked(p.confirm).mockResolvedValue(false as never);

      await runCreate(
        { kind: "create", mode: "custom", installDependencies: true, initializeGit: true },
        { interactive: true },
        { cwd: root },
      );

      // Asked straight after the project type, not after every question.
      expect(vi.mocked(p.select).mock.calls).toHaveLength(4);
      expect(vi.mocked(p.text).mock.calls[1][0]).toMatchObject({ initialValue: "my-app" });
      expect(vi.mocked(p.log.warn).mock.calls[0][0]).toContain("npm package name");
      expect(vi.mocked(generateProject).mock.calls.at(-1)?.[0]).toMatchObject({ name: "my-app" });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
