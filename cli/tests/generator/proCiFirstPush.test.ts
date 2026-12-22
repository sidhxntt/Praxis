import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CloudProvider, ProCapability, proCapabilities, ProStack, resolveProCapabilities } from "../../src/config/pro";
import { ProPraxisConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
import { loadModuleChangelog } from "../../src/lifecycle/changelog";
import { runDoctor } from "../../src/lifecycle/doctor";
import { writeFingerprints } from "../../src/lifecycle/fingerprints";
import { withoutFingerprints } from "../lifecycle/helpers";

// Found by pushing generated Pro projects (every capability, Kubernetes and Terraform, and the
// minimal profile) to GitHub: golangci-lint, gosec, govulncheck and Trivy failed the generated CI.
// docs/edge-case-status.md has the runs.

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-pro-ci-"));
  roots.push(root);
  return root;
}

function proConfig(stack: ProStack, requested: ProCapability[], cloud: CloudProvider = "aws"): ProPraxisConfig {
  const resolved = resolveProCapabilities(requested);
  return {
    schemaVersion: 3,
    name: "ci-api",
    projectType: "pro-backend",
    pro: {
      stack,
      requestedCapabilities: requested,
      resolvedCapabilities: resolved,
      ...(resolved.includes("terraform") ? { cloud } : {}),
    },
    installDependencies: false,
    initializeGit: false,
  };
}

const all = [...proCapabilities];
const repository = path.resolve(__dirname, "../../..");
const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

async function goFiles(directory: string, base = directory): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...(await goFiles(full, base)));
    else if (entry.name.endsWith(".go")) found.push(path.relative(base, full));
  }
  return found;
}

/** The step of a workflow that uses `action`, up to the next step. */
function step(workflow: string, action: string): string {
  const start = workflow.indexOf(`- uses: ${action}@`);
  expect(start, action).toBeGreaterThan(-1);
  const next = workflow.indexOf("\n      - ", start + 1);
  return workflow.slice(start, next < 0 ? undefined : next);
}

describe("generated Pro CI passes on its first push", () => {
  it("pins golangci-lint to one exact release, in the workflow only", async () => {
    const project = await generateProject(proConfig("go-gin", all), { cwd: await tempRoot() });
    const workflow = await read(project, ".github/workflows/ci.yml");
    const lint = step(workflow, "golangci/golangci-lint-action");
    expect(lint).toMatch(/\n {8}with:\n(?: {10}#[^\n]*\n)* {10}version: v\d+\.\d+\.\d+\n?$/);
    // Without a version the action installs the newest golangci-lint, so a release with new checks
    // would fail every generated project. One pin, so nothing else can disagree with it.
    expect(workflow.match(/version: v\d+\.\d+\.\d+/g)).toHaveLength(1);
    expect(workflow).not.toMatch(/version: latest/);
  });

  it("runs the Go patch release the repository's own runtime checks use", async () => {
    const project = await generateProject(proConfig("go-gin", []), { cwd: await tempRoot() });
    const workflow = await read(project, ".github/workflows/ci.yml");
    const generated = /GO_VERSION: "([\d.]+)"/.exec(workflow)?.[1];
    const runtime = /GO_VERSION: "([\d.]+)"/.exec(await read(repository, ".github/workflows/generated-runtime.yml"))?.[1];
    expect(generated).toBeDefined();
    expect(generated).toBe(runtime);
    // Go 1.26.5's standard library has vulnerabilities govulncheck reports as reachable.
    const [, minor, patch] = generated!.split(".").map(Number);
    expect(minor > 26 || patch >= 12, generated).toBe(true);
    expect(workflow).toContain("go-version: ${{ env.GO_VERSION }}");
  });

  it.each<ProStack>(["go-gin", "python-django"])("%s scans the image with Trivy at HIGH and CRITICAL, ignoring only unfixed findings", async (stack) => {
    const project = await generateProject(proConfig(stack, []), { cwd: await tempRoot() });
    const trivy = step(await read(project, ".github/workflows/ci.yml"), "aquasecurity/trivy-action");
    expect(trivy).toContain("severity: HIGH,CRITICAL");
    expect(trivy).toContain('exit-code: "1"');
    expect(trivy).toMatch(/\n {10}ignore-unfixed: true\n?$/);
    expect(trivy).not.toMatch(/trivyignores|skip-dirs|skip-files/);
  });

  it("removes pip from the Django runtime image and keeps it in the builder", async () => {
    const project = await generateProject(proConfig("python-django", all), { cwd: await tempRoot() });
    const dockerfile = await read(project, "Dockerfile");
    const [builder, runtime] = dockerfile.split(/^FROM python:3\.13-slim AS runtime$/m);
    expect(runtime).toBeDefined();
    expect(builder).toContain("pip install --no-cache-dir pdm==");
    const lines = runtime.split("\n").filter((line) => line && !line.startsWith("#"));
    expect(lines[0]).toBe("RUN python -m pip uninstall --yes pip setuptools wheel");
    expect(runtime).not.toMatch(/pip install/);
  });

  it("checks or discards every Close error in Go code, with every capability", async () => {
    const project = await generateProject(proConfig("go-gin", all), { cwd: await tempRoot() });
    const unchecked: string[] = [];
    for (const file of await goFiles(project)) {
      const lines = (await read(project, file)).split("\n");
      lines.forEach((line, index) => {
        // A statement that calls Close and drops its error is what errcheck reports. pgxpool's
        // Pool.Close and franz-go's Client.Close return nothing, so those are the allowed forms.
        const returnsNothing = /^\s*(defer\s+)?(\w+\.)?pool\.Close\(\)\s*$/.test(line)
          || (file === path.join("internal", "platform", "events", "events.go") && /^\s*e\.client\.Close\(\)\s*$/.test(line));
        if (/^\s*(defer\s+)?[\w.]+\.Close(Now)?\([^()]*\)\s*$/.test(line) && !returnsNothing) {
          unchecked.push(`${file}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(unchecked).toEqual([]);
    const realtime = await read(project, "internal/modules/realtime/handler.go");
    expect(realtime).not.toMatch(/case <-failed:/);
    const search = await read(project, "internal/platform/search/search.go");
    expect(search).toContain("elasticsearch.New(options...)");
    expect(search).not.toContain("elasticsearch.NewClient(");
  });

  it("names every gosec rule its health-check probe triggers", async () => {
    const project = await generateProject(proConfig("go-gin", []), { cwd: await tempRoot() });
    const main = await read(project, "cmd/api/main.go");
    expect(main).toMatch(/http\.DefaultClient\.Do\(request\) \/\/ #nosec G107 G704 -- /);
  });
});

describe("doctor --fix brings a project from before the first-push CI fixes up to date", () => {
  const ENTRIES: Array<[module: string, id: string]> = [
    ["pro.gin", "golangci-lint-pin"],
    ["pro.gin", "go-patch-release"],
    ["pro.gin", "trivy-unfixed"],
    ["pro.gin", "healthcheck-gosec"],
    ["pro.django", "trivy-unfixed"],
    ["pro.django", "runtime-pip"],
    ["pro.capability.redis-cache", "deferred-close"],
    ["pro.capability.search", "errcheck-deprecated"],
    ["pro.capability.realtime", "errcheck"],
  ];
  const FILES = [
    ".github/workflows/ci.yml",
    "Dockerfile",
    "cmd/api/main.go",
    "internal/httpserver/realtime.go",
    "internal/search/elasticsearch.go",
  ];

  /** The project as Praxis 1.4.5 wrote it before these fixes: each repair undone, latest first. */
  async function makeOld(project: string, stack: ProStack): Promise<string[]> {
    const changelog = loadModuleChangelog().modules;
    const undone: string[] = [];
    for (const [module, id] of [...ENTRIES].reverse()) {
      if (module === (stack === "go-gin" ? "pro.django" : "pro.gin")) continue;
      const entry = changelog[module]?.find((item) => item.id === id);
      expect(entry, `${module} ${id}`).toBeDefined();
      for (const repair of entry!.repair ?? []) {
        const file = path.join(project, repair.file);
        let text: string;
        try {
          text = await readFile(file, "utf8");
        } catch {
          continue; // a Go capability's file in a Django project
        }
        if (!text.includes(repair.replace ?? "\0")) continue;
        expect(text.split(repair.replace!).length, `${id} ${repair.file}`).toBe(2);
        await writeFile(file, text.replace(repair.replace!, repair.find!));
        undone.push(`${module} ${id}`);
      }
    }
    const recordPath = path.join(project, "praxis.config.json");
    const record = JSON.parse(await read(project, "praxis.config.json"));
    await writeFile(recordPath, `${JSON.stringify({ ...record, praxisVersion: "1.4.5" }, null, 2)}\n`);
    return undone;
  }

  async function same(project: string, expected: string, label: string): Promise<void> {
    for (const file of FILES) {
      const theirs = await read(expected, file).catch(() => undefined);
      if (theirs === undefined) continue;
      expect(await read(project, file), `${label} ${file}`).toBe(theirs);
    }
  }

  // The Gin repairs patch the 1.x layout (internal/httpserver, internal/search), which 2.0
  // no longer writes, so a fresh project cannot be turned back into a 1.4.5 one here; doctor
  // still finds them in a 1.x project (changelogModules keeps pro.core and pro.gin).
  it.each<ProStack>(["python-django"])("on %s with every capability, with fingerprints, ends where a fresh project starts", async (stack) => {
    const config = proConfig(stack, all);
    const expected = await generateProject(config, { cwd: await tempRoot(), praxisVersion: "9.9.9" });
    const project = await generateProject(config, { cwd: await tempRoot(), praxisVersion: "9.9.9" });
    const undone = await makeOld(project, stack);
    expect(undone.length, stack).toBe(2);
    await writeFingerprints(project, "1.4.5");

    const report = await runDoctor({ cwd: project, praxisVersion: "9.9.9" });
    const defects = report.findings.filter((item) => item.code === "known-defect").map((item) => item.message);
    for (const label of undone) {
      const id = label.split(" ")[1];
      expect(defects.some((message) => message.includes(id)), `${stack} ${label}`).toBe(true);
    }

    await runDoctor({ cwd: project, praxisVersion: "9.9.9", fix: true });
    await same(project, expected, stack);
    const after = await runDoctor({ cwd: project, praxisVersion: "9.9.9" });
    expect(after.findings.filter((item) => item.code === "known-defect"), stack).toEqual([]);
  });

  it("reports none of these defects in a fresh project", async () => {
    for (const stack of ["go-gin", "python-django"] as const) {
      for (const requested of [[], all]) {
        const project = await generateProject(proConfig(stack, requested), { cwd: await tempRoot(), praxisVersion: "9.9.9" });
        const report = await runDoctor({ cwd: project, praxisVersion: "9.9.9" });
        expect(report.findings.filter((item) => item.code === "known-defect"), `${stack} ${requested.length}`).toEqual([]);
      }
    }
  });

  it("patches the files a capability writes whole from their hash when the project has no fingerprints", async () => {
    for (const stack of ["python-django"] as const) {
      const config = proConfig(stack, ["realtime", "search"]);
      const expected = await generateProject(config, { cwd: await tempRoot(), praxisVersion: "9.9.9" });
      const project = await generateProject(config, { cwd: await tempRoot(), praxisVersion: "9.9.9" });
      await makeOld(project, stack);
      await withoutFingerprints(project);
      await runDoctor({ cwd: project, praxisVersion: "9.9.9", fix: true });
      for (const file of ["Dockerfile"]) expect(await read(project, file), `${stack} ${file}`).toBe(await read(expected, file));
    }
  });
});
