import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CloudProvider, ProCapability, ProStack, resolveProCapabilities } from "../../src/config/pro";
import { ProPraxisConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-pro-locks-"));
  roots.push(root);
  return root;
}

function proConfig(stack: ProStack, requested: ProCapability[], cloud?: CloudProvider): ProPraxisConfig {
  const resolved = resolveProCapabilities(requested);
  return {
    schemaVersion: 3,
    name: "locked-api",
    projectType: "pro-backend",
    pro: {
      stack,
      requestedCapabilities: requested,
      resolvedCapabilities: resolved,
      ...(resolved.includes("terraform") ? { cloud: cloud ?? "aws" } : {}),
    },
    installDependencies: false,
    initializeGit: false,
  };
}

async function generate(stack: ProStack, requested: ProCapability[] = [], cloud?: CloudProvider): Promise<string> {
  return generateProject(proConfig(stack, requested, cloud), { cwd: await tempRoot() });
}

const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

/** A Dockerfile without its quoted messages, which name the commands to run. */
const commands = (dockerfile: string) => dockerfile.replace(/"[^"\n]*"/g, '""');

describe("Pro images install from a lockfile", () => {
  it("copies pdm.lock and installs only what it pins in the Django image", async () => {
    const dockerfile = await read(await generate("python-django", ["background-jobs"]), "Dockerfile");
    expect(dockerfile).toContain("COPY pyproject.toml pdm.lock* ./");
    const guard = dockerfile.indexOf("test -f pdm.lock ||");
    const install = dockerfile.indexOf("RUN pdm install --check --frozen-lockfile --prod --no-editable");
    expect(guard).toBeGreaterThan(0);
    expect(dockerfile).toContain("pdm.lock is missing. Run 'pdm lock' (or 'pdm install') and commit pdm.lock.");
    expect(install).toBeGreaterThan(guard);
    // Every pdm call in the image is the checked, frozen install.
    expect(commands(dockerfile).match(/\bpdm (install|sync|lock)\b[^\n]*/g)).toEqual(["pdm install --check --frozen-lockfile --prod --no-editable"]);
  });

  it.each([
    ["no capabilities", [] as ProCapability[]],
    ["the capabilities that add binaries", ["background-jobs", "scheduled-jobs", "seed-data"] as ProCapability[]],
  ])("builds the Go image read-only from go.sum with %s", async (_label, requested) => {
    const dockerfile = await read(await generate("go-gin", requested), "Dockerfile");
    expect(commands(dockerfile)).not.toContain("go mod tidy");
    const readonly = dockerfile.indexOf("ENV GOFLAGS=-mod=readonly");
    const guard = dockerfile.indexOf("test -f go.sum ||");
    const download = dockerfile.indexOf("RUN go mod download && go mod verify");
    const source = dockerfile.indexOf("COPY . .");
    expect(readonly).toBeGreaterThan(0);
    expect(dockerfile).toContain("go.sum is missing. Run 'go mod tidy' and commit go.sum.");
    expect(readonly).toBeLessThan(guard);
    expect(guard).toBeLessThan(download);
    expect(download).toBeLessThan(source);
    const builds = [...dockerfile.matchAll(/go build /g)].map((match) => match.index ?? 0);
    expect(builds.length).toBe(1 + requested.length);
    for (const build of builds) expect(build).toBeGreaterThan(source);
  });

  it("requires a committed, current pdm.lock in the Django CI", async () => {
    const ci = await read(await generate("python-django"), ".github/workflows/ci.yml");
    const guard = ci.indexOf("pdm.lock is missing");
    const install = ci.indexOf("run: pdm install --check --frozen-lockfile ||");
    expect(guard).toBeGreaterThan(ci.indexOf("setup-pdm"));
    expect(install).toBeGreaterThan(guard);
    expect(install).toBeLessThan(ci.indexOf("pdm run ruff"));
    expect(ci).toContain("pdm.lock does not match pyproject.toml. Run 'pdm lock' and commit the result.");
    expect(ci).not.toMatch(/run: pdm install\s*$/m);
  });

  it("writes the lockfile in the install step generation runs", async () => {
    for (const [stack, command, args] of [["python-django", "pdm", ["install"]], ["go-gin", "go", ["mod", "tidy"]]] as const) {
      const runCommand = vi.fn(async () => undefined);
      await generateProject({ ...proConfig(stack, []), installDependencies: true }, { cwd: await tempRoot(), runCommand });
      expect(runCommand).toHaveBeenCalledWith(command, args, expect.any(String));
    }
  });

  it("tells a --no-install project how to write and commit the lockfile", async () => {
    const django = await read(await generate("python-django"), "README.md");
    expect(django).toContain("## Locked dependencies");
    expect(django).toContain("```sh\npdm lock\n```");
    expect(django).toContain("Dependabot can update `pyproject.toml` but not `pdm.lock`");
    const go = await read(await generate("go-gin"), "README.md");
    expect(go).toContain("## Locked dependencies");
    expect(go).toContain("`GOFLAGS=-mod=readonly`");
    for (const readme of [django, go]) {
      expect(readme).toContain("The images install from the committed lockfile");
      expect(readme.indexOf("## Locked dependencies")).toBeGreaterThan(readme.indexOf("## Run the full stack"));
    }
  });

  it("names the lockfile steps in AGENTS.md", async () => {
    const agents = await read(await generate("python-django"), "AGENTS.md");
    expect(agents).toContain("pdm.lock is committed");
    expect(agents).toContain("Dependencies install exactly as pdm.lock pins them");
    expect(agents).toContain("`pdm lock`");
  });
});
