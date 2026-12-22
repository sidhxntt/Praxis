import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CloudProvider, ProCapability, proCapabilities, ProStack, resolveProCapabilities } from "../../src/config/pro";
import { PraxisConfig, ProPraxisConfig } from "../../src/config/schema";
import { parseConfigV4 } from "../../src/config/v4";
import { toEngineConfig } from "../../src/config/view";
import { CHECKOV_ACCEPTED as SOURCE, checkovScopes, renderCheckovConfig } from "../../src/generator/checkov";
import { generateProject } from "../../src/generator/generate";
import { addModule } from "../../src/lifecycle/add";
import { runDiff } from "../../src/lifecycle/diff";
import { runDoctor } from "../../src/lifecycle/doctor";
import { writeFingerprints } from "../../src/lifecycle/fingerprints";
import { loadModuleChangelog } from "../../src/lifecycle/changelog";
import { flowConfig, withoutFingerprints } from "../lifecycle/helpers";
// @ts-expect-error The runtime harness is plain JavaScript.
import { CHECKOV_ACCEPTED as HARNESS_ACCEPTED } from "../../scripts/runtime/infra.mjs";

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

/** The ids under a top-level key of a generated .checkov.yaml, with the comment line above each. */
function entries(config: string, key: string): Array<{ id: string; comment: string }> {
  const lines = config.split("\n");
  const start = lines.indexOf(`${key}:`);
  if (start < 0) return [];
  const found: Array<{ id: string; comment: string }> = [];
  for (let index = start + 1; index < lines.length && lines[index].startsWith("  "); index += 1) {
    const item = /^ {2}- "?([^"]+)"?$/.exec(lines[index]);
    if (item) found.push({ id: item[1], comment: lines[index - 1].replace(/^ {2}# /, "") });
  }
  return found;
}

/** A Dockerfile without its quoted messages, which name the commands to run. */
const commands = (dockerfile: string) => dockerfile.replace(/"[^"\n]*"/g, '""');

const ids = (config: string) => entries(config, "skip-check").map((entry) => entry.id);
const all = [...proCapabilities];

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
    expect(install).toBeLessThan(ci.indexOf("pdm run format-check"));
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

  it("keeps the lockfile out of the fingerprints, and doctor, diff and doctor --fix leave it alone", async () => {
    for (const [stack, lockfile] of [["python-django", "pdm.lock"], ["go-gin", "go.sum"]] as const) {
      // The install step runs after composition, so its lockfile is never fingerprinted;
      // the lifecycle commands treat it as install output, not as a project edit.
      const runCommand = vi.fn(async (_command: string, _args: string[], cwd: string) => {
        await writeFile(path.join(cwd, lockfile), `# written by the install step for ${stack}\n`);
      });
      const project = await generateProject(
        { ...proConfig(stack, ["kubernetes"]), installDependencies: true },
        { cwd: await tempRoot(), runCommand, praxisVersion: "9.9.9" },
      );
      const fingerprints = JSON.parse(await read(project, "praxis.fingerprints.json")).files;
      expect(fingerprints, stack).not.toHaveProperty(lockfile);
      expect(fingerprints, stack).toHaveProperty(".checkov.yaml");
      const report = await runDoctor({ cwd: project, praxisVersion: "9.9.9" });
      expect(report.findings, stack).toEqual([]);
      const diff = await runDiff({ cwd: project, praxisVersion: "9.9.9" });
      expect(diff.lockfiles, stack).toEqual([lockfile]);
      const before = await read(project, lockfile);
      await runDoctor({ cwd: project, praxisVersion: "9.9.9", fix: true });
      expect(await read(project, lockfile), stack).toBe(before);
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
    expect(agents).toContain("dependencies install exactly as pdm.lock pins them");
    expect(agents).toContain("`pdm lock`");
  });
});

describe("Checkov configuration in generated Pro projects", () => {
  it("writes .checkov.yaml from the same accepted findings for Express, without the Django and Gin image finding", async () => {
    const express: PraxisConfig = { ...flowConfig(), installDependencies: false, initializeGit: false };
    expect(checkovScopes(express)).toEqual(["project"]);
    const text = renderCheckovConfig(express) ?? "";
    expect(ids(text)).toEqual(["CKV_OPENAPI_4", "CKV_OPENAPI_5"]);
    for (const { id, comment } of entries(text, "skip-check")) expect(comment, id).toBe(SOURCE.checks[id].reason);
    // A full-stack workspace's CI scans backend/, where the root docker-compose.yml is not.
    const fullstack = express.projectType === "fullstack";
    expect(entries(text, "skip-path")).toEqual(fullstack ? [] : [{ id: "docker-compose.yml", comment: SOURCE.paths["docker-compose.yml"].reason }]);
    const project = await generateProject(express, { cwd: await tempRoot() });
    expect(await read(project, fullstack ? "backend/.checkov.yaml" : ".checkov.yaml")).toBe(text);
    expect(existsSync(path.join(project, fullstack ? ".checkov.yaml" : "backend/.checkov.yaml"))).toBe(false);

    const backendOnly = parseConfigV4({
      schemaVersion: 4, name: "api", shape: "backend", packageManager: "npm",
      backend: { architecture: "server", stack: "express", auth: { provider: "jwt" }, infrastructure: { kubernetes: true, terraform: "gcp" } },
    });
    const view = toEngineConfig(backendOnly);
    expect(checkovScopes(view)).toEqual(["project", "kubernetes", "gcp"]);
    const withInfrastructure = renderCheckovConfig(view) ?? "";
    expect(ids(withInfrastructure)).toEqual(Object.entries(SOURCE.checks)
      .filter(([, entry]) => ["project", "kubernetes", "gcp"].includes(entry.scope) && (!entry.stacks || entry.stacks.includes("express")))
      .map(([id]) => id));
    expect(ids(withInfrastructure)).not.toContain("CKV_DOCKER_2");
    expect(entries(withInfrastructure, "skip-path")).toEqual([{ id: "docker-compose.yml", comment: SOURCE.paths["docker-compose.yml"].reason }]);
  });

  it.each([
    ["no Kubernetes or Terraform", [] as ProCapability[], undefined, ["project"]],
    ["Kubernetes", ["kubernetes"] as ProCapability[], undefined, ["project", "kubernetes"]],
    ["Terraform on AWS", ["terraform"] as ProCapability[], "aws", ["project", "kubernetes", "aws"]],
    ["Terraform on Azure", ["terraform"] as ProCapability[], "azure", ["project", "kubernetes", "azure"]],
    ["Terraform on Google Cloud", all, "gcp", ["project", "kubernetes", "gcp"]],
  ] as const)("accepts exactly the findings for %s", async (_label, requested, cloud, scopes) => {
    const config = proConfig("go-gin", [...requested], cloud);
    expect(checkovScopes(config)).toEqual(scopes);
    const project = await generateProject(config, { cwd: await tempRoot() });
    const text = await read(project, ".checkov.yaml");
    expect(text).toBe(renderCheckovConfig(config));
    const expected = Object.entries(SOURCE.checks).filter(([, entry]) => (scopes as readonly string[]).includes(entry.scope));
    expect(ids(text)).toEqual(expected.map(([id]) => id));
    // Each skipped check sits under a comment with its reason.
    for (const { id, comment } of entries(text, "skip-check")) expect(comment, id).toBe(SOURCE.checks[id].reason);
    expect(entries(text, "skip-path")).toEqual([{ id: "docker-compose.yml", comment: SOURCE.paths["docker-compose.yml"].reason }]);
    if (!scopes.includes("kubernetes" as never)) expect(text).not.toContain("CKV_K8S");
    for (const other of ["AWS", "AZURE", "GCP"]) {
      if (!scopes.includes(other.toLowerCase() as never)) expect(text).not.toMatch(new RegExp(`CKV2?_${other}_`));
    }
  });

  it("passes .checkov.yaml to the checkov-action step on both stacks", async () => {
    for (const stack of ["python-django", "go-gin"] as const) {
      const ci = await read(await generate(stack), ".github/workflows/ci.yml");
      expect(ci, stack).toMatch(/bridgecrewio\/checkov-action@[0-9a-f]{40} # v[\d.]+\n {8}with:\n {10}directory: \.\n(?: {10}#.*\n)* {10}config_file: \.checkov\.yaml\n/);
    }
  });

  it("brings the Kubernetes entries when kubernetes is added later", async () => {
    const project = await generate("go-gin", ["sentry"]);
    expect(ids(await read(project, ".checkov.yaml"))).not.toContain("CKV_K8S_21");
    await addModule("kubernetes", { cwd: project, install: false, praxisVersion: "9.9.9" });
    expect(ids(await read(project, ".checkov.yaml"))).toContain("CKV_K8S_21");
  });

  it("gives every accepted finding a reason and a known scope", () => {
    for (const group of [SOURCE.checks, SOURCE.paths, SOURCE.inline]) {
      for (const [id, entry] of Object.entries(group)) {
        expect(entry.reason.length, id).toBeGreaterThan(20);
        expect(["project", "kubernetes", "aws", "azure", "gcp"], id).toContain(entry.scope);
      }
    }
    for (const id of Object.keys(SOURCE.inline)) expect(SOURCE.checks[id], `${id} is accepted inline and project-wide`).toBeUndefined();
  });
});

describe("Checkov: the harness and generated projects accept the same findings", () => {
  it("reads CHECKOV_ACCEPTED from the generator's list", () => {
    expect(Object.keys(HARNESS_ACCEPTED)).toEqual(Object.keys(SOURCE.checks));
    for (const [id, entry] of Object.entries(SOURCE.checks)) expect(HARNESS_ACCEPTED[id].reason).toBe(entry.reason);
  });

  it("puts every harness-accepted check into some generated .checkov.yaml", () => {
    const generated = new Set<string>();
    for (const cloud of ["aws", "azure", "gcp"] as const) {
      for (const stack of ["go-gin", "python-django"] as const) {
        for (const id of ids(renderCheckovConfig(proConfig(stack, all, cloud)) ?? "")) generated.add(id);
      }
    }
    expect([...generated].sort()).toEqual(Object.keys(HARNESS_ACCEPTED).sort());
  });

  it("suppresses each inline finding on exactly the resources the list names, with its reason", async () => {
    const templates = path.resolve("templates");
    const found = new Map<string, Set<string>>();
    const add = (id: string, resource: string, reason: string, where: string) => {
      const entry = SOURCE.inline[id];
      expect(entry, `${where}: ${id} is not in inline`).toBeDefined();
      expect(reason, `${where}: ${id}`).toBe(entry.reason);
      expect(entry.resources, `${where}: ${id}`).toContain(resource);
      if (!found.has(id)) found.set(id, new Set());
      found.get(id)?.add(resource);
    };
    const walk = async (directory: string): Promise<string[]> => {
      const files: string[] = [];
      for (const item of await readdir(directory, { withFileTypes: true })) {
        const full = path.join(directory, item.name);
        if (item.isDirectory()) files.push(...await walk(full));
        else if (/\.(ya?ml|tf)$/.test(item.name)) files.push(full);
      }
      return files;
    };
    for (const module of (await readdir(templates)).filter((name) => name.startsWith("pro.") || name.startsWith("infra."))) {
      for (const file of await walk(path.join(templates, module))) {
        const text = await readFile(file, "utf8");
        const where = path.relative(templates, file);
        for (const document of text.split(/^---$/m)) {
          const name = /^metadata:\n {2}name: (\S+)/m.exec(document)?.[1] ?? "";
          for (const match of document.matchAll(/checkov\.io\/skip\d+: "([A-Z0-9_]+)=(.*)"$/gm)) {
            add(match[1], name, match[2].replace(/\\"/g, "\""), where);
          }
        }
        for (const block of text.matchAll(/^resource "[^"]+" "([^"]+)" \{\n((?: {2}#.*\n)*)/gm)) {
          for (const match of block[2].matchAll(/#checkov:skip=([A-Z0-9_]+):(.*)$/gm)) add(match[1], block[1], match[2], where);
        }
        expect(text.match(/checkov:skip|checkov\.io\/skip/g)?.length ?? 0, `${where} has a suppression the test cannot read`)
          .toBe([...text.matchAll(/checkov\.io\/skip\d+: "|#checkov:skip=/g)].length);
      }
    }
    for (const [id, entry] of Object.entries(SOURCE.inline)) {
      expect([...(found.get(id) ?? [])].sort(), id).toEqual([...entry.resources].sort());
    }
  });
});

describe("doctor --fix brings a project from before the lockfile and Checkov fixes up to date", () => {
  const repairs = (module: string, id: string) =>
    loadModuleChangelog().modules[module].find((entry) => entry.id === id)?.repair ?? [];

  /** The project as Praxis wrote it before the fixes: each repair undone, no .checkov.yaml. */
  async function makeOld(project: string, module: string): Promise<void> {
    for (const id of ["locked-image", "checkov-config"]) {
      for (const step of repairs(module, id)) {
        const file = path.join(project, step.file);
        const text = await readFile(file, "utf8");
        expect(text.split(step.replace ?? "").length, `${id} ${step.file}`).toBe(2);
        await writeFile(file, text.replace(step.replace ?? "", step.find ?? ""));
      }
    }
    await rm(path.join(project, ".checkov.yaml"));
    const recordPath = path.join(project, "praxis.config.json");
    const record = JSON.parse(await readFile(recordPath, "utf8"));
    await writeFile(recordPath, `${JSON.stringify({ ...record, praxisVersion: "1.4.5" }, null, 2)}\n`);
  }

  // Django is server.django since phase 3: these repairs are text replacements in the 1.x pro.django
  // files, so they are exercised on Gin's 1.x template; tests/lifecycle/doctor.test.ts covers Django's.
  it.each([
    ["go-gin", "pro.gin", ["background-jobs", "seed-data", "kubernetes"] as ProCapability[]],
  ] as const)("on %s, with fingerprints, ends where a fresh project starts", async (stack, module, requested) => {
    const config = proConfig(stack, [...requested]);
    const expected = await generateProject(config, { cwd: await tempRoot(), praxisVersion: "9.9.9" });
    const project = await generateProject(config, { cwd: await tempRoot(), praxisVersion: "9.9.9" });
    await makeOld(project, module);
    await writeFingerprints(project, "1.4.5");

    const report = await runDoctor({ cwd: project, praxisVersion: "9.9.9" });
    const defects = report.findings.filter((item) => item.code === "known-defect").map((item) => item.message);
    expect(defects.some((message) => message.includes("checkov-config")), stack).toBe(true);
    expect(defects.some((message) => message.includes("locked-image")), stack).toBe(true);

    await runDoctor({ cwd: project, praxisVersion: "9.9.9", fix: true });
    for (const file of ["Dockerfile", ".github/workflows/ci.yml", ".checkov.yaml"]) {
      expect(await read(project, file), `${stack} ${file}`).toBe(await read(expected, file));
    }
    const after = await runDoctor({ cwd: project, praxisVersion: "9.9.9" });
    expect(after.findings.filter((item) => item.code === "known-defect"), stack).toEqual([]);
  });

  it("patches an unedited Go Dockerfile from its hash when the project has no fingerprints", async () => {
    for (const requested of [[], ["background-jobs"], ["scheduled-jobs", "seed-data"]] as ProCapability[][]) {
      const config = proConfig("go-gin", requested);
      const expected = await generateProject(config, { cwd: await tempRoot(), praxisVersion: "9.9.9" });
      const project = await generateProject(config, { cwd: await tempRoot(), praxisVersion: "9.9.9" });
      await makeOld(project, "pro.gin");
      await withoutFingerprints(project);
      await runDoctor({ cwd: project, praxisVersion: "9.9.9", fix: true });
      expect(await read(project, "Dockerfile"), requested.join()).toBe(await read(expected, "Dockerfile"));
    }
  });
});
