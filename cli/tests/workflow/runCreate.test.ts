import * as p from "@clack/prompts";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Reporter } from "../../src/workflow/reporter";
import { quickConfig } from "../../src/config/schema";
import { runCreate } from "../../src/workflow/runCreate";
import { resolveUiStyle } from "../../src/ui/resolveUi";
import { GenerateOptions, generateProject, PostGenerateError } from "../../src/generator/generate";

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
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), message: vi.fn() },
}));
vi.mock("../../src/workflow/welcome", () => ({
  showWelcome: vi.fn(async () => undefined),
}));
vi.mock("../../src/generator/generate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/generator/generate")>()),
  generateProject: vi.fn(async () => "/tmp/acme"),
}));
vi.mock("../../src/ui/resolveUi", () => ({
  resolveUiStyle: vi.fn(async () => "ora"),
}));

beforeEach(() => {
  vi.clearAllMocks();
  // Install and Git default to no; the plan is confirmed.
  vi.mocked(p.confirm).mockImplementation((async (options: { message: string }) =>
    options.message === "Create this project?") as never);
});

/** A prompt message without the dimmed key hint on multiple-choice questions. */
function messageOf(message: unknown): string {
  // eslint-disable-next-line no-control-regex
  return String(message).replace(/\u001b\[[0-9;]*m/g, "").replace(/ \(space to select, enter to confirm\)$/, "");
}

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

    await runCreate({
      kind: "create",
      projectName: undefined,
      mode: "custom",
      configPath: undefined,
      installDependencies: true,
      initializeGit: true,
    });

    const frameworkPrompt = vi.mocked(p.select).mock.calls[2][0];
    expect(frameworkPrompt.options.map(({ value, label }) => ({ value, label }))).toEqual([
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
    expect(vi.mocked(p.multiselect).mock.calls.map(([options]) => messageOf(options.message)))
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

    await runCreate({
      kind: "create",
      projectName: undefined,
      mode: "custom",
      configPath: undefined,
      installDependencies: true,
    });

    const reliability = vi.mocked(p.multiselect).mock.calls[4][0];
    expect(messageOf(reliability.message)).toBe("Kubernetes reliability");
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
      fail: push("fail"),
      message: (body) => lines.push(`message:${body.join("|")}`),
      print: push("print"),
      info: push("info"),
      warn: push("warn"),
      error: push("error"),
      note: (body, title) => lines.push(`note:${title}:${body}`),
      outro: push("outro"),
    };
  }

  /** A generator that reports its steps like the real one, writing one file. */
  function fakeGenerate(root: string) {
    return vi.fn(async (config: { name: string }, options: GenerateOptions) => {
      const destination = path.join(root, config.name);
      options.progress?.composing?.();
      await mkdir(destination, { recursive: true });
      await writeFile(path.join(destination, "README.md"), "");
      options.progress?.composed?.(destination);
      for (const step of [
        { command: "npm", args: ["install"], purpose: "", skipFlag: "--no-install" as const },
        { command: "git", args: ["init"], purpose: "", skipFlag: "--no-git" as const },
      ]) {
        options.progress?.commandStarted?.(step, [step]);
        options.progress?.commandFinished?.(step);
      }
      return destination;
    });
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
        { generate: fakeGenerate(root), cwd: root },
      );
    } finally {
      write.mockRestore();
    }
    const text = out.join("");
    expect(text).toContain("Creating:\n  Project    Full-stack, TypeScript\n");
    expect(text).toContain("  Then runs  npm install, git init\n");
    expect(text).toContain("Generating acme...");
    expect(text).toMatch(/Generated 1 file in acme \(\d+\.\ds\)/);
    expect(text).toMatch(/Installing dependencies \(npm install\)\.\.\.\nInstalled dependencies \(npm install\) \(\d+\.\ds\)/);
    expect(text).toMatch(/acme is ready \(\d+\.\ds\)\./);
    expect(text).toContain("Next steps:\n  cd acme\n");
    expect(text).toContain("docker run -d --name acme-db");
    expect(text).toContain("Learn more:\n  acme/README.md");
    // The interactive builder alone repeats the answers as flags.
    expect(text).not.toContain("Same project without questions");
    expect(text).not.toContain("Happy building");
    // eslint-disable-next-line no-control-regex
    expect(text).not.toMatch(/\u001b\[/);
    expect(p.spinner).not.toHaveBeenCalled();
  });

  it("names the failed command and shows its last lines when setup fails", async () => {
    const root = await tempRoot();
    const reporter = recorder();
    const failure = new PostGenerateError(
      path.join(root, "acme"),
      { command: "npm", args: ["install"], purpose: "to install dependencies", skipFlag: "--no-install" },
      [],
      new Error("npm exited with code 1"),
      ["npm error code ETARGET", "npm error notarget No matching version found for left-pad@99.0.0."],
    );
    await expect(runCreate(
      { ...base, mode: "quick", projectName: "acme" },
      { interactive: false },
      { generate: vi.fn(async () => { throw failure; }), reporter, cwd: root },
    )).rejects.toBe(failure);
    expect(reporter.lines).toContainEqual("message:Last lines from npm install:|npm error code ETARGET|npm error notarget No matching version found for left-pad@99.0.0.");
    expect(reporter.lines.some((line) => line.startsWith("fail:Generation failed"))).toBe(false);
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

describe("the plan and the summary in the interactive builder", () => {
  function answerFrontend() {
    vi.mocked(p.text).mockResolvedValue("acme" as never);
    vi.mocked(p.select)
      .mockResolvedValueOnce("frontend" as never)
      .mockResolvedValueOnce("typescript" as never)
      .mockResolvedValueOnce("vue" as never)
      .mockResolvedValueOnce("pnpm" as never);
    vi.mocked(p.multiselect).mockResolvedValue(["docker"] as never);
  }

  it("shows the plan, asks before writing, and writes nothing when declined", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-plan-"));
    try {
      answerFrontend();
      vi.mocked(p.confirm).mockImplementation((async () => false) as never);
      await expect(runCreate(
        { kind: "create", mode: "custom", installDependencies: true, initializeGit: false },
        { interactive: true },
        { cwd: root },
      )).rejects.toThrow("Operation cancelled");
      const [body, title] = vi.mocked(p.note).mock.calls[0];
      expect(title).toBe("Ready to create");
      expect(body).toContain("Frontend   Vue, Tailwind + shadcn/ui, starter page");
      expect(body).toContain("Deploy     Docker");
      expect(body).toContain("Packages   pnpm");
      expect(body).toContain(`Folder     acme${path.sep}`);
      expect(body).toContain("Then runs  nothing (no install, no git init)");
      expect(vi.mocked(p.confirm).mock.calls.at(-1)?.[0]).toMatchObject({ message: "Create this project?", initialValue: true });
      expect(p.cancel).toHaveBeenCalledWith("Nothing was written.");
      expect(generateProject).not.toHaveBeenCalled();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("ends with copyable next steps and the same project as flags", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-plan-"));
    const out: string[] = [];
    const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      out.push(String(chunk));
      return true;
    });
    try {
      answerFrontend();
      vi.mocked(generateProject).mockResolvedValueOnce(path.join(root, "acme"));
      await runCreate(
        { kind: "create", mode: "custom", installDependencies: false, initializeGit: false },
        { interactive: true },
        { cwd: root },
      );
    } finally {
      write.mockRestore();
      await rm(root, { recursive: true, force: true });
    }
    // eslint-disable-next-line no-control-regex
    const text = out.join("").replace(/\u001b\[[0-9;]*m/g, "");
    expect(vi.mocked(p.outro).mock.calls[0][0]).toMatch(/^acme is ready \(\d+\.\ds\)\. Happy building/);
    expect(text).toContain("Next steps\n  cd acme\n  pnpm install\n  pnpm run dev\n");
    expect(text).toContain("Same project without questions\n  npx praxiflow acme --type frontend --language typescript");
    expect(text).toContain("--deploy docker --pm pnpm --no-install --no-git");
    // No frame characters on the command lines, so they copy cleanly.
    expect(text).not.toMatch(/^[│|].*npx praxiflow/m);
  });

  it("warns when the project name looks like a mistyped command", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-plan-"));
    try {
      const reporter = { intro: vi.fn(), start: vi.fn(), stop: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), note: vi.fn(), outro: vi.fn() };
      await runCreate(
        { kind: "create", mode: "custom", projectName: "doctr", installDependencies: false, initializeGit: false },
        { interactive: true },
        { cwd: root, reporter, resolveConfig: vi.fn(async () => quickConfig("doctr")), generate: vi.fn(async () => path.join(root, "doctr")) },
      );
      expect(reporter.warn.mock.calls[0][0]).toContain('Did you mean "praxiflow doctor"?');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
