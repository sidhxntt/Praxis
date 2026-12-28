import * as p from "@clack/prompts";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plainReporter, Reporter } from "../../src/workflow/reporter";
import { quickConfig } from "../../src/config/schema";
import { runCreate } from "../../src/workflow/runCreate";
import { GenerateOptions, generateProject, PostGenerateError } from "../../src/generator/generate";
import { scriptedIO } from "./builderHarness";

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
  resolveUiStyle: vi.fn(async () => "omni"),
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
      "splash:Praxis: the architecture foundation for agentic development",
      "resolve",
    ]);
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
    expect(text).toContain("docker compose up -d --wait postgres");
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


describe("the interactive builder in runCreate", () => {
  const planner = vi.fn(async () => ["(plan)"]);
  const custom = { kind: "create" as const, mode: "custom" as const, installDependencies: false, initializeGit: false };

  async function inTemp<T>(run: (root: string) => Promise<T>): Promise<T> {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-builder-run-"));
    try {
      return await run(root);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  it("generates what the builder's answers describe, with no second plan or confirmation", async () => {
    await inTemp(async (root) => {
      const io = scriptedIO([["name", "acme"], ["shape", "frontend"], ["framework", "vite"], ["design", "template"]]);
      vi.mocked(generateProject).mockResolvedValueOnce(path.join(root, "acme"));
      await runCreate(custom, { interactive: true }, {
        cwd: root,
        builderIO: io,
        planner,
        builderContext: { chooseUiStyle: async () => "omni", hasTool: () => true },
      });
      expect(vi.mocked(generateProject).mock.calls.at(-1)?.[0]).toMatchObject({
        name: "acme",
        projectType: "frontend",
        frontend: { framework: "vite", ui: { mode: "template", style: "omni" } },
        deployment: ["docker"],
        packageManager: "npm",
      });
      expect(io.events.filter((event) => event === "show Plan")).toHaveLength(1);
      expect(p.note).not.toHaveBeenCalled();
      expect(p.confirm).not.toHaveBeenCalled();
    });
  });

  it("declining at the plan writes nothing and stops like a cancelled question", async () => {
    await inTemp(async (root) => {
      const io = scriptedIO([["action", "cancel"]]);
      await expect(runCreate({ ...custom, projectName: "acme" }, { interactive: true }, { cwd: root, builderIO: io, planner }))
        .rejects.toThrow("Operation cancelled");
      expect(io.events.at(-1)).toBe("cancel Nothing was written.");
      expect(generateProject).not.toHaveBeenCalled();
    });
  });

  it("the plan the builder shows is the dry composition, and --dry-run does not print it twice", async () => {
    await inTemp(async (root) => {
      const io = scriptedIO([["shape", "frontend"], ["framework", "astro"]]);
      const out: string[] = [];
      await runCreate(
        { ...custom, projectName: "site", dryRun: true },
        { interactive: true },
        { cwd: root, builderIO: io, reporter: plainReporter((line) => out.push(line)), builderContext: { hasTool: () => true } },
      );
      const action = io.screens.find((item) => item.step === "action")!.screen;
      expect(action.kind === "select" && action.choices[0].label).toBe("Yes, show the dry run (nothing is written)");
      expect(io.plans[0]).toContain("Modules");
      expect(io.plans[0].join("\n")).toMatch(/frontend\.astro\s+Astro app/);
      expect(out.join("\n")).not.toContain("Project tree");
      expect(out.join("\n")).toContain("Dry run complete: nothing was written.");
      expect(generateProject).not.toHaveBeenCalled();
    });
  });

  it("ends with copyable next steps and the same project as flags", async () => {
    await inTemp(async (root) => {
      const out: string[] = [];
      const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
        out.push(String(chunk));
        return true;
      });
      try {
        vi.mocked(generateProject).mockResolvedValueOnce(path.join(root, "acme"));
        const io = scriptedIO([["shape", "frontend"], ["framework", "vue"], ["frontendDeploy", ["docker"]], ["packageManager", "pnpm"]]);
        await runCreate({ ...custom, projectName: "acme" }, { interactive: true }, { cwd: root, builderIO: io, planner });
      } finally {
        write.mockRestore();
      }
      // eslint-disable-next-line no-control-regex
      const text = out.join("").replace(/\u001b\[[0-9;]*m/g, "");
      expect(vi.mocked(p.outro).mock.calls[0][0]).toMatch(/^acme is ready \(\d+\.\ds\)\. Happy building/);
      // The finish card: how to start it, the next commands and the MCP line.
      expect(text).toContain("Start it\n    cd acme\n    pnpm install\n    pnpm run dev\n");
      expect(text).toContain("Next 3 commands\n    praxiflow ");
      expect(text).toContain("claude mcp add praxiflow -- npx -y praxiflow@latest mcp");
      expect(text).toContain("Same project without questions\n    npx praxiflow acme --type frontend --language typescript");
      expect(text).toContain("--deploy docker --pm pnpm --no-install --no-git");
      // No frame characters on the command lines, so they copy cleanly.
      expect(text).not.toMatch(/^[│|].*npx praxiflow/m);
    });
  });

  it("warns when the project name looks like a mistyped command", async () => {
    await inTemp(async (root) => {
      const reporter = { intro: vi.fn(), start: vi.fn(), stop: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), note: vi.fn(), outro: vi.fn() };
      await runCreate(
        { ...custom, projectName: "doctr" },
        { interactive: true },
        { cwd: root, reporter, resolveConfig: vi.fn(async () => quickConfig("doctr")), generate: vi.fn(async () => path.join(root, "doctr")) },
      );
      expect(reporter.warn.mock.calls[0][0]).toContain('Did you mean "praxiflow doctor"?');
    });
  });
});
