import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseCommand, CreateCommand } from "../../src/cli/command";
import { createProject, listFiles, planProject, prepareConfig } from "../../src/cli/project";
import { describeError } from "../../src/cli/output";
import { runCreate } from "../../src/workflow/runCreate";
import { validateConfig } from "../../src/config/schema";

async function tempRoot(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "praxis-agent-"));
}

/** Runs the create workflow as the CLI would without a terminal, capturing stdout. */
async function create(args: string[], cwd: string): Promise<{ json?: Record<string, unknown>; text: string }> {
  const command = parseCommand(args) as CreateCommand;
  const written: string[] = [];
  await runCreate(command, { interactive: false }, { cwd, write: (text) => written.push(text) });
  const text = written.join("\n");
  return { text, json: command.json ? JSON.parse(text) : undefined };
}

describe("--json and --dry-run", () => {
  it("--dry-run --json reports exactly the files a real run writes, and writes nothing", async () => {
    const root = await tempRoot();
    const args = ["shop", "--type", "fullstack", "--framework", "vite", "--database", "postgres", "--deploy", "docker", "--no-install", "--no-git"];
    const { json: plan } = await create([...args, "--dry-run", "--json"], root);
    expect(await readdir(root)).toEqual([]);
    expect(plan).toMatchObject({
      ok: true,
      dryRun: true,
      destination: path.join(root, "shop"),
      projectName: "shop",
      // The module IDs praxis.config.json records (2.0 names).
      modules: [
        "workspace.fullstack",
        "server.express",
        "database.postgres",
        "auth.jwt",
        "infra.compose",
        "foundation.core",
        "frontend.vite",
        "styling.tailwind-shadcn",
        "foundation.design",
        "deployment.docker",
      ],
      commands: [],
    });
    const { json: result } = await create([...args, "--json"], root);
    expect(result).toMatchObject({ ok: true, dryRun: false, destination: path.join(root, "shop"), commandsRun: [] });
    expect(result!.files).toEqual(plan!.files);
    expect(await listFiles(path.join(root, "shop"))).toEqual(plan!.files);
    expect(result!.files).toContain("praxis.config.json");
    expect(result!.nextSteps).toEqual(plan!.nextSteps);
    expect((result!.nextSteps as string[])[0]).toBe("cd shop");
    const record = JSON.parse(await readFile(path.join(root, "shop", "praxis.config.json"), "utf8"));
    expect(result!.config).toEqual(record);
    expect(record.$schema).toMatch(/^https:\/\/unpkg\.com\/praxiflow@.+\/schema\/praxis\.config\.schema\.json$/);
  }, 60_000);

  it("a human-readable dry run prints the builder's plan and writes nothing", async () => {
    const root = await tempRoot();
    const lines: string[] = [];
    const original = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((chunk: string | Uint8Array) => {
      lines.push(String(chunk));
      return true;
    }) as typeof process.stdout.write;
    try {
      await runCreate(parseCommand(["site", "--type", "frontend", "--framework", "astro", "--dry-run"]) as CreateCommand, { interactive: false }, { cwd: root });
    } finally {
      process.stdout.write = original;
    }
    const text = lines.join("");
    // The same plan the interactive builder shows (spec 11.2): tree, modules, commands, package manager.
    expect(text).toContain("Plan (dry run: nothing was written):");
    expect(text).toMatch(/Package manager {2}npm \d+\.\d+\.\d+ \(pinned in package\.json\)/);
    expect(text).toMatch(/Project tree\n {4}site\/ +\d+ files\n/);
    expect(text).toMatch(/Modules\n {4}foundation\.core .*\n {4}frontend\.astro +Astro app\n {4}styling\.tailwind-shadcn /);
    expect(text).toMatch(/Commands that will run\n {4}npm install\n {4}git init\n/);
    expect(text).toContain("Dry run complete: nothing was written.");
    expect(await readdir(root)).toEqual([]);
  }, 60_000);

  it("--config with a team preset and a positional name, plus a flag override", async () => {
    const root = await tempRoot();
    await writeFile(
      path.join(root, "team.json"),
      JSON.stringify({ projectType: "backend", language: "typescript", backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" }, deployment: [], packageManager: "pnpm" }),
    );
    const { json } = await create(["billing", "--config", "team.json", "--capabilities", "redis-cache", "--dry-run", "--json"], root);
    // The 1.x preset is read and the record is written as schema version 4.
    expect(json).toMatchObject({
      ok: true,
      projectName: "billing",
      config: {
        schemaVersion: 4,
        name: "billing",
        shape: "backend",
        packageManager: "pnpm",
        backend: { stack: "express", auth: { provider: "jwt" }, capabilities: { requested: ["redis-cache"] } },
      },
    });
    expect(json!.modules).toContain("capability.redis-cache");
  }, 60_000);

  it("a team preset without a name asks for one", async () => {
    const root = await tempRoot();
    await writeFile(path.join(root, "team.json"), JSON.stringify({ projectType: "pro-backend", pro: { stack: "go-gin", requestedCapabilities: [] } }));
    await expect(create(["--config", "team.json", "--json"], root)).rejects.toThrow('the file sets no "name"');
  });

  it("a destination that exists is an error with a stable code", async () => {
    const root = await tempRoot();
    await create(["dup", "--type", "backend", "--no-install", "--no-git", "--json"], root);
    let error: unknown;
    try {
      await create(["dup", "--type", "backend", "--no-install", "--no-git", "--json"], root);
    } catch (caught) {
      error = caught;
    }
    expect(describeError(error)).toMatchObject({ code: "destination_exists" });
  }, 60_000);
});

describe("prepareConfig", () => {
  it("accepts answers alone, a partial config with extends, and reports modules", async () => {
    const root = await tempRoot();
    await writeFile(path.join(root, "team.json"), JSON.stringify({ projectType: "frontend", language: "typescript", frontend: { framework: "vue", styling: "tailwind-shadcn" }, deployment: [], packageManager: "npm" }));
    const fromAnswers = await prepareConfig({}, { name: "a", answers: { type: "frontend" } });
    expect(fromAnswers.modules).toEqual(["foundation.core", "frontend.next", "styling.tailwind-shadcn", "foundation.design"]);
    const fromPreset = await prepareConfig({ extends: "./team.json", name: "b" }, { baseDirectory: root });
    expect(fromPreset.config).toMatchObject({ name: "b", frontend: { framework: "vue" } });
    await expect(prepareConfig({ projectType: "frontend" })).rejects.toThrow("name is required");
  });
});

describe("planProject and createProject", () => {
  it("plan and creation agree for a Pro project, and the plan names the post-generation commands", async () => {
    const root = await tempRoot();
    const config = validateConfig({
      schemaVersion: 3,
      name: "api",
      projectType: "pro-backend",
      pro: { stack: "go-gin", requestedCapabilities: ["redis-cache"], resolvedCapabilities: ["redis-cache"] },
    });
    const plan = await planProject(config, { cwd: root });
    expect(plan.commands.map((step) => step.command)).toEqual(["go", "git"]);
    const created = await createProject({ ...config, installDependencies: false, initializeGit: false }, { cwd: root });
    expect(created.files).toEqual(plan.files);
    expect(created.commandsRun).toEqual([]);
    expect(created.nextSteps).toContain("go mod tidy");
  }, 60_000);
});
