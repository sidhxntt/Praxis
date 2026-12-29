#!/usr/bin/env node

// Validates the Kubernetes manifests and Terraform that Praxis generates for the
// server stacks (the language-neutral infra.kubernetes and infra.terraform.* templates).
//
//   node scripts/runtime/infra.mjs [--kubernetes] [--terraform] [--cloud aws,azure,gcp]
//                                  [--stack express,gin,django]
//                                  [--no-tflint] [--no-checkov] [--out DIR] [--keep]
//
// Kubernetes: `kubectl kustomize k8s/base` (or `kustomize build`) piped to
// kubeconform -strict against the pinned Kubernetes version's schemas. Custom
// resources are validated against the community CRD catalog when it has a
// schema; only the kinds listed in SKIPPED_KINDS are skipped. Then Checkov
// scans the rendered manifests and k8s/tools.
//
// Terraform: per cloud, `terraform fmt -check`, Checkov, `terraform init
// -backend=false`, `terraform validate`, `terraform test` with terraform-tests/<cloud>.tftest.hcl
// (every provider mocked and every run a plan: no account, no credentials, nothing created), and
// <cloud>.offline.tftest.hcl (the real providers, cut off from the network), then
// tflint with that cloud's ruleset (errors and warnings fail).
//
// Checkov fails on any finding that CHECKOV_ACCEPTED does not list with a reason. Each
// project is also scanned whole with its own generated .checkov.yaml, as its CI does,
// and that scan must have no failed check at all.
//
// Each check runs for the smallest profile that writes the files and for the
// all-capability profile, which adds the optional manifests and .tf files. On
// Express, "all" is every capability Express composes today (EXPRESS_ALL).
//
// --specs runs the static capability specs instead (capabilities/specs: the
// infrastructure capabilities' content assertions and these same checks, each
// once per project) on the all-capability project of each stack and cloud:
//
//   node scripts/runtime/infra.mjs --specs [--stack express,gin,django] [--cloud aws,azure,gcp]

import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { capture, cliRoot, log, run } from "./lib.mjs";

const require = createRequire(import.meta.url);

export const KUBERNETES_VERSION = "1.33.0";
const CRD_CATALOG = "https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json";
// Custom resources the catalog has no schema for. Keep this list short and explicit:
// kubeconform's -ignore-missing-schemas would also hide a misspelled core kind.
export const SKIPPED_KINDS = [];

export const CLOUDS = ["aws", "azure", "gcp"];

/** The server stacks, in the order the checks run. */
export const STACKS = ["gin", "django", "express"];

/**
 * The capabilities Express composes besides authentication, Kubernetes and Terraform: all
 * of them since phase 2 (each in its pro.capability.* folder, or the infrastructure
 * templates). The all-capability profile adds social sign-in and fine-grained permissions
 * to JWT auth. Terraform implies autoscaling, high-availability, cloud-secrets,
 * edge-protection and database-resilience, which need a cloud.
 */
export const EXPRESS_ALL = [
  "redis-cache", "background-jobs", "scheduled-jobs", "email-tasks", "object-storage", "search", "realtime", "kafka",
  "feature-flags", "seed-data", "sentry", "prometheus", "opentelemetry", "elk", "synthetic-monitoring", "load-testing",
  "compliance-audit", "nginx", "disaster-recovery",
];

/** The Checkov release CI installs (pip install checkov==CHECKOV_VERSION). */
export const CHECKOV_VERSION = "3.4.15";

/**
 * The Checkov findings Praxis accepts, each with its reason, read from the file the
 * generator writes each Pro project's .checkov.yaml from (src/generator/checkov-accepted.json),
 * so the harness and the generated CI accept the same list. `checks` is skipped everywhere
 * here; `inline` entries are suppressed on their resources in the templates themselves
 * (checkov.io/skipN annotations, #checkov:skip comments), so Checkov reports them as skipped.
 */
export const CHECKOV_SOURCE = JSON.parse(readFileSync(path.join(cliRoot, "src/generator/checkov-accepted.json"), "utf8"));

/** Check id to { reason, scope } for every check accepted project-wide. docs/testing.md summarises them. */
export const CHECKOV_ACCEPTED = CHECKOV_SOURCE.checks;

/** Failed Checkov checks (from a JSON report) that CHECKOV_ACCEPTED does not cover. */
export function unacceptedFindings(report, accepted = CHECKOV_ACCEPTED) {
  const blocks = Array.isArray(report) ? report : [report];
  const findings = [];
  for (const block of blocks) {
    for (const failed of block?.results?.failed_checks ?? []) {
      if (accepted[failed.check_id]) continue;
      findings.push({ check: failed.check_id, name: failed.check_name, resource: failed.resource, file: failed.file_path });
    }
  }
  return findings;
}

async function checkov(directory, framework, outputDirectory) {
  await rm(outputDirectory, { recursive: true, force: true });
  await mkdir(outputDirectory, { recursive: true });
  const result = await capture("checkov", [
    "--directory", directory, "--framework", framework, "--quiet", "--compact", "--skip-download",
    "--output", "json", "--output-file-path", outputDirectory,
  ], { timeout: 15 * 60_000 });
  let report;
  try {
    report = JSON.parse(await readFile(path.join(outputDirectory, "results_json.json"), "utf8"));
  } catch {
    throw new Error(`checkov wrote no JSON report (exit ${result.code}):\n${result.output.slice(-3000)}`);
  }
  const findings = unacceptedFindings(report);
  const summary = (Array.isArray(report) ? report : [report]).map((block) => block?.summary).filter(Boolean)
    .map((value) => `${value.passed} passed, ${value.failed} failed (accepted or not)`).join("; ");
  log(`checkov ${framework}: ${summary || "no resources"}`);
  if (findings.length) {
    throw new Error(`checkov found ${findings.length} finding(s) that are not accepted in CHECKOV_ACCEPTED:\n${findings
      .map((finding) => `  ${finding.check} ${finding.resource} (${finding.file}): ${finding.name}`).join("\n")}`);
  }
}

/**
 * Checkov over the whole generated project with its own .checkov.yaml, as the generated
 * CI's checkov-action step runs it (every framework: Dockerfile, workflows, OpenAPI,
 * secrets, raw and Kustomize-rendered manifests, Terraform). Nothing beyond what the
 * project's configuration and inline suppressions accept may fail.
 */
async function checkovProject(project, outputDirectory) {
  await rm(outputDirectory, { recursive: true, force: true });
  await mkdir(outputDirectory, { recursive: true });
  const result = await capture("checkov", [
    "--directory", project, "--config-file", path.join(project, ".checkov.yaml"), "--quiet", "--compact", "--skip-download",
    "--output", "json", "--output-file-path", outputDirectory,
  ], { cwd: project, timeout: 15 * 60_000 });
  let report;
  try {
    report = JSON.parse(await readFile(path.join(outputDirectory, "results_json.json"), "utf8"));
  } catch {
    throw new Error(`checkov wrote no JSON report (exit ${result.code}):\n${result.output.slice(-3000)}`);
  }
  const blocks = Array.isArray(report) ? report : [report];
  log(`checkov project: ${blocks.map((block) => `${block?.check_type} ${block?.summary?.passed ?? 0} passed, ${block?.summary?.failed ?? 0} failed, ${block?.summary?.skipped ?? 0} skipped`).join("; ")}`);
  const findings = unacceptedFindings(report, {});
  if (findings.length) {
    throw new Error(`checkov with the project's .checkov.yaml found ${findings.length} finding(s); the generated CI would fail:\n${findings
      .map((finding) => `  ${finding.check} ${finding.resource} (${finding.file}): ${finding.name}`).join("\n")}`);
  }
}

export const TFLINT_RULESETS = {
  aws: { name: "aws", source: "github.com/terraform-linters/tflint-ruleset-aws", version: "0.45.0" },
  azure: { name: "azurerm", source: "github.com/terraform-linters/tflint-ruleset-azurerm", version: "0.29.0" },
  gcp: { name: "google", source: "github.com/terraform-linters/tflint-ruleset-google", version: "0.36.0" },
};

/** The .tflint.hcl the harness passes with --config; generated projects ship none. */
export function tflintConfig(cloud) {
  const ruleset = TFLINT_RULESETS[cloud];
  return [
    "config {",
    "  call_module_type = \"local\"",
    "}",
    "",
    "plugin \"terraform\" {",
    "  enabled = true",
    "  preset  = \"recommended\"",
    "}",
    "",
    `plugin "${ruleset.name}" {`,
    "  enabled = true",
    `  version = "${ruleset.version}"`,
    `  source  = "${ruleset.source}"`,
    "}",
    "",
  ].join("\n");
}

function loadCli() {
  try {
    return {
      generateProject: require(path.join(cliRoot, "dist/generator/generate.js")).generateProject,
      pro: require(path.join(cliRoot, "dist/config/pro.js")),
    };
  } catch {
    throw new Error("Build the CLI first: npm run build in cli/ (or npm run build:cli at the repository root).");
  }
}

/**
 * A backend-only project on `stack` with the profile's capabilities. Django and Gin
 * are written as 1.x Pro records, as in 1.x; Express as a version 4 record with JWT
 * auth, Kubernetes chosen, and Terraform on `cloud` when the profile has it.
 */
export function infraConfig(name, stack, profile, cloud, pro) {
  const base = { name, installDependencies: false, initializeGit: false };
  if (stack === "express") {
    const all = profile === "all";
    return {
      ...base,
      schemaVersion: 4,
      shape: "backend",
      packageManager: "npm",
      backend: {
        architecture: "server",
        stack: "express",
        auth: { provider: "jwt", ...(all ? { social: true, fineGrained: true } : {}) },
        capabilities: { requested: all ? [...EXPRESS_ALL] : [] },
        infrastructure: { kubernetes: true, terraform: cloud ?? null },
      },
    };
  }
  const requested = profile === "all" ? [...pro.proCapabilities] : [profile];
  return {
    ...base,
    schemaVersion: 3,
    projectType: "pro-backend",
    pro: {
      stack: stack === "gin" ? "go-gin" : "python-django",
      requestedCapabilities: requested,
      resolvedCapabilities: pro.resolveProCapabilities(requested),
      ...(cloud ? { cloud } : {}),
    },
  };
}

async function generate(cli, root, name, stack, profile, cloud) {
  return cli.generateProject(infraConfig(name, stack, profile, cloud, cli.pro), {
    cwd: root, templatesRoot: path.join(cliRoot, "templates"),
  });
}

async function render(directory) {
  const kubectl = await capture("kubectl", ["kustomize", directory], { timeout: 120_000 });
  if (kubectl.code === 0) return kubectl.output;
  const kustomize = await capture("kustomize", ["build", directory], { timeout: 120_000 });
  if (kustomize.code === 0) return kustomize.output;
  throw new Error(`kustomize failed for ${directory}:\n${kubectl.output}\n${kustomize.output}`);
}

function kubeconformArgs(files) {
  return [
    "-strict", "-summary", "-output", "text",
    "-kubernetes-version", KUBERNETES_VERSION,
    "-schema-location", "default",
    "-schema-location", CRD_CATALOG,
    ...(SKIPPED_KINDS.length ? ["-skip", SKIPPED_KINDS.join(",")] : []),
    ...files,
  ];
}

const TERRAFORM_ENV = () => ({
  TF_PLUGIN_CACHE_DIR: process.env.TF_PLUGIN_CACHE_DIR ?? path.join(os.tmpdir(), "praxis-terraform-plugin-cache"),
  TF_IN_AUTOMATION: "1",
  CHECKPOINT_DISABLE: "1",
});

const INFRA_TOOLS = {
  kubeconform: "kubeconform (go install github.com/yannh/kubeconform/cmd/kubeconform@v0.8.0)",
  "checkov-kubernetes": `checkov (pip install checkov==${CHECKOV_VERSION})`,
  terraform: "terraform",
  tflint: "tflint (go install github.com/terraform-linters/tflint@v0.66.0, or a release from GitHub)",
  "checkov-terraform": `checkov (pip install checkov==${CHECKOV_VERSION})`,
  "checkov-project": `checkov (pip install checkov==${CHECKOV_VERSION})`,
};

const TERRAFORM_TESTS = path.join(cliRoot, "scripts/runtime/terraform-tests");

/**
 * Sends every request of a provider to a closed port on this machine and hides any cloud
 * credentials, so the offline plan cannot reach an account even by mistake.
 */
const OFFLINE_ENV = {
  HTTPS_PROXY: "http://127.0.0.1:9", HTTP_PROXY: "http://127.0.0.1:9", NO_PROXY: "",
  https_proxy: "http://127.0.0.1:9", http_proxy: "http://127.0.0.1:9", no_proxy: "",
  AWS_SHARED_CREDENTIALS_FILE: os.devNull, AWS_CONFIG_FILE: os.devNull, AWS_EC2_METADATA_DISABLED: "true",
  AWS_ACCESS_KEY_ID: "", AWS_SECRET_ACCESS_KEY: "", AWS_SESSION_TOKEN: "", AWS_PROFILE: "",
  ARM_CLIENT_ID: "", ARM_CLIENT_SECRET: "", ARM_CLIENT_CERTIFICATE: "", ARM_CLIENT_CERTIFICATE_PATH: "", ARM_OIDC_TOKEN: "",
  // Otherwise the Azure provider asks Azure for its regions and services before it plans.
  ARM_PROVIDER_ENHANCED_VALIDATION: "false",
  GOOGLE_APPLICATION_CREDENTIALS: os.devNull, GOOGLE_CREDENTIALS: "", GOOGLE_OAUTH_ACCESS_TOKEN: "",
};

/**
 * The Azure provider plans only after it has a token, and reads the caller's identity from it. This
 * answers, on this machine only, as a managed identity endpoint does, with a token that is signed
 * by nobody and opens nothing.
 */
async function withFakeAzureToken(work) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const id = (last) => `00000000-0000-0000-0000-00000000000${last}`;
  const access_token = `${encode({ alg: "none" })}.${encode({ appid: id(1), oid: id(2), tid: id(3) })}.none`;
  const server = createServer((_request, response) => response
    .writeHead(200, { "content-type": "application/json" })
    .end(JSON.stringify({ access_token, token_type: "Bearer", expires_in: "3600" })));
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  try {
    return await work({ ARM_MSI_ENDPOINT: `http://127.0.0.1:${server.address().port}/token` });
  } finally {
    server.close();
  }
}

/**
 * `terraform test` on a generated module, after init. It plans the module with mocked
 * providers, which `validate` cannot replace: conditions, counts, variable rules and what the
 * resources are connected to. Mocks skip the providers' own rules (name lengths, arguments that
 * need each other), so where the provider can plan without its cloud, <cloud>.offline.tftest.hcl
 * does that too. Each test file, and the <cloud>.override.tf the mocked run may have for what a
 * mock cannot give, is copied in for its run and removed after it, so the scans see only what
 * Praxis generated.
 */
async function terraformTest(directory, cloud, step) {
  const suites = [
    [`${cloud}.tftest.hcl`, "terraform test (mocked providers, plan only)", {}],
    [`${cloud}.offline.tftest.hcl`, "terraform test (real providers, no network, plan only)", OFFLINE_ENV],
    ...(existsSync(path.join(directory, "disaster-recovery.tf"))
      ? [[`${cloud}.disaster-recovery.tftest.hcl`, "terraform test (the recovery deployment, no network, plan only)", OFFLINE_ENV]]
      : []),
  ];
  for (const [name, title, extraEnv] of suites) {
    if (!existsSync(path.join(TERRAFORM_TESTS, name))) continue;
    const file = path.join(directory, "praxis.tftest.hcl");
    const override = path.join(directory, "praxis_override.tf");
    const overrides = path.join(TERRAFORM_TESTS, name.replace(".tftest.hcl", ".override.tf"));
    await copyFile(path.join(TERRAFORM_TESTS, name), file);
    if (existsSync(overrides)) await copyFile(overrides, override);
    const test = (env) => step(title, "terraform", ["test", "-no-color"], { ...extraEnv, ...env });
    try {
      await (cloud === "azure" && extraEnv === OFFLINE_ENV ? withFakeAzureToken(test) : test());
    } finally {
      await rm(file, { force: true });
      await rm(override, { force: true });
    }
  }
}

const infraRuns = new Map();

/**
 * One infrastructure check from a capability spec (`kind: "infra"`), against a
 * generated project: kubeconform, terraform (fmt -check, init -backend=false,
 * validate, test with mocked providers), tflint, or Checkov over the rendered manifests, the Terraform or the
 * whole project with its .checkov.yaml. Each check runs once per project, however
 * many specs name it. Throws with what failed.
 */
export function runInfraCheck(check, { project, cloud, workDir }) {
  const key = `${project}\0${check}`;
  if (!infraRuns.has(key)) infraRuns.set(key, infraCheck(check, { project, cloud, workDir }));
  return infraRuns.get(key);
}

async function infraCheck(check, { project, cloud, workDir }) {
  const scratch = path.join(workDir, `infra-${check}`);
  await mkdir(scratch, { recursive: true });
  const tool = check.startsWith("checkov") ? "checkov" : check;
  // capture() reports a command that could not start as exit code -1.
  if ((await capture(tool, [tool === "kubeconform" ? "-v" : "--version"], { timeout: 120_000 })).code === -1) {
    throw new Error(`${tool} is not installed; install ${INFRA_TOOLS[check]}`);
  }
  if (check === "kubeconform" || check === "checkov-kubernetes") {
    const rendered = path.join(scratch, "rendered.yaml");
    await writeFile(rendered, await render(path.join(project, "k8s/base")));
    const files = [rendered];
    try {
      for (const file of await readdir(path.join(project, "k8s/tools"))) if (/\.ya?ml$/.test(file)) files.push(path.join(project, "k8s/tools", file));
    } catch {
      // No tools directory for this profile.
    }
    if (check === "kubeconform") {
      await run("kubeconform", kubeconformArgs(files), { cwd: project });
      return;
    }
    const scan = path.join(scratch, "scan");
    await mkdir(scan, { recursive: true });
    for (const file of files) await copyFile(file, path.join(scan, path.basename(file)));
    await checkov(scan, "kubernetes", path.join(scratch, "report"));
    return;
  }
  if (check === "checkov-project") {
    await checkovProject(project, path.join(scratch, "report"));
    return;
  }
  const directory = path.join(project, "infra/terraform");
  if (check === "checkov-terraform") {
    await checkov(directory, "terraform", path.join(scratch, "report"));
    return;
  }
  const env = TERRAFORM_ENV();
  await mkdir(env.TF_PLUGIN_CACHE_DIR, { recursive: true });
  const step = (executable, args, extraEnv) => run(executable, args, { cwd: directory, env: { ...env, ...extraEnv }, timeout: 15 * 60_000 });
  if (check === "terraform") {
    await step("terraform", ["fmt", "-check", "-diff", "-recursive"]);
    await step("terraform", ["init", "-backend=false", "-input=false", "-no-color"]);
    await step("terraform", ["validate", "-no-color"]);
    if (!cloud) throw new Error("terraform test needs the project's cloud (the providers to mock)");
    await terraformTest(directory, cloud, (_name, ...command) => step(...command));
    return;
  }
  if (check === "tflint") {
    if (!cloud) throw new Error("tflint needs the project's cloud (the Terraform module's provider)");
    const config = path.join(scratch, `tflint-${cloud}.hcl`);
    await writeFile(config, tflintConfig(cloud));
    await step("tflint", ["--init", "--config", config]);
    await step("tflint", ["--config", config, "--format", "compact", "--minimum-failure-severity", "warning"]);
    return;
  }
  throw new Error(`unknown infrastructure check "${check}"`);
}

async function checkKubernetes(cli, root, options, results) {
  for (const stack of options.stacks) {
    // The cloud changes the secret store and storage classes, so the full profile runs once per cloud.
    const profiles = [["kubernetes", "kubernetes", undefined], ...CLOUDS.map((cloud) => [`all-${cloud}`, "all", cloud])];
    for (const [variant, profile, cloud] of profiles) {
      const label = `kubernetes ${stack} ${variant}`;
      try {
        const name = `k8s-${stack}-${variant}`;
        const project = await generate(cli, root, name, stack, profile, cloud);
        const rendered = path.join(root, `${name}.rendered.yaml`);
        await writeFile(rendered, await render(path.join(project, "k8s/base")));
        const files = [rendered];
        const tools = path.join(project, "k8s/tools");
        try {
          for (const file of await readdir(tools)) if (/\.ya?ml$/.test(file)) files.push(path.join(tools, file));
        } catch {
          // No tools directory for this profile.
        }
        log(`\n--- ${label}: kubectl kustomize k8s/base | kubeconform -strict`);
        await run("kubeconform", kubeconformArgs(files), { cwd: project });
        if (options.checkov) {
          // Checkov reads the rendered output, so the Kustomize namespace and labels count.
          log(`\n--- ${label}: checkov (rendered k8s/base and k8s/tools)`);
          const scan = path.join(root, `${name}.checkov`);
          await rm(scan, { recursive: true, force: true });
          await mkdir(scan, { recursive: true });
          for (const file of files) await copyFile(file, path.join(scan, path.basename(file)));
          await checkov(scan, "kubernetes", path.join(root, `${name}.checkov-report`));
          log(`\n--- ${label}: checkov over the project with its .checkov.yaml (as the generated CI runs it)`);
          await checkovProject(project, path.join(root, `${name}.checkov-project-report`));
        }
        results.push({ check: label, status: "passed" });
      } catch (error) {
        results.push({ check: label, status: "failed", error: String(error?.message ?? error) });
        process.stderr.write(`${label} FAILED: ${error?.message ?? error}\n`);
      }
    }
  }
}

async function checkTerraform(cli, root, clouds, options, results) {
  const env = TERRAFORM_ENV();
  await mkdir(env.TF_PLUGIN_CACHE_DIR, { recursive: true });
  // Terraform is the same for every stack; Gin covers it, and Express too when chosen. Django runs
  // when it is asked for without Gin (--stack django).
  const stacks = options.stacks.includes("gin") ? options.stacks.filter((stack) => stack !== "django") : options.stacks;
  for (const stack of stacks.length ? stacks : ["gin"]) for (const cloud of clouds) {
    for (const profile of ["terraform", "all"]) {
      const label = `terraform ${stack} ${cloud} ${profile}`;
      try {
        // The longest name Praxis accepts (40 characters), so that a cloud's name limits show here.
        const name = profile === "all" ? `tf-${stack}-${cloud}-all-`.padEnd(40, "longest-name-") : `tf-${stack}-${cloud}-${profile}`;
        const project = await generate(cli, root, name.replace(/-$/, "x"), stack, profile, cloud);
        const directory = path.join(project, "infra/terraform");
        const step = (name, executable, args, extraEnv) => {
          log(`\n--- ${label}: ${name}`);
          return run(executable, args, { cwd: directory, env: { ...env, ...extraEnv }, timeout: 15 * 60_000 });
        };
        await step("terraform fmt -check", "terraform", ["fmt", "-check", "-diff", "-recursive"]);
        if (options.checkov) {
          // Before init, so the downloaded providers and modules are not scanned.
          log(`\n--- ${label}: checkov`);
          await checkov(directory, "terraform", path.join(root, `tf-${stack}-${cloud}-${profile}.checkov-report`));
          log(`\n--- ${label}: checkov over the project with its .checkov.yaml (as the generated CI runs it)`);
          await checkovProject(project, path.join(root, `tf-${stack}-${cloud}-${profile}.checkov-project-report`));
        }
        await step("terraform init -backend=false", "terraform", ["init", "-backend=false", "-input=false", "-no-color"]);
        await step("terraform validate", "terraform", ["validate", "-no-color"]);
        await terraformTest(directory, cloud, step);
        if (options.tflint) {
          const config = path.join(root, `tflint-${cloud}.hcl`);
          await writeFile(config, tflintConfig(cloud));
          await step("tflint --init", "tflint", ["--init", "--config", config]);
          // Warnings fail too (an unused variable, a deprecated attribute): the templates have none.
          await step("tflint", "tflint", ["--config", config, "--format", "compact", "--minimum-failure-severity", "warning"]);
        }
        results.push({ check: label, status: "passed" });
      } catch (error) {
        results.push({ check: label, status: "failed", error: String(error?.message ?? error) });
        process.stderr.write(`${label} FAILED: ${error?.message ?? error}\n`);
      }
    }
  }
}

/**
 * The static capability specs (kubernetes, terraform, autoscaling,
 * high-availability, cloud-secrets, edge-protection, database-resilience,
 * disaster-recovery) on the all-capability project of each stack and cloud.
 */
async function checkSpecs(cli, root, options, results) {
  const { loadEngine, newNonce, runSpecs, specsFor, specStack, staticExecutors } = await import("./capabilities/runner.mjs");
  const engine = loadEngine();
  const all = cli.pro.resolveProCapabilities([...cli.pro.proCapabilities]);
  const specs = specsFor(all, "static");
  const table = [];
  for (const stack of options.stacks) {
    for (const cloud of options.clouds) {
      const label = `specs ${stack} ${cloud}`;
      const name = `specs-${stack}-${cloud}`;
      const capabilities = [];
      try {
        const project = await generate(cli, root, name, stack, "all", cloud);
        const executors = staticExecutors({ root: project, cloud, workDir: path.join(root, `${name}.work`) });
        const scope = { nonce: newNonce(), project: { name, root: project }, services: {}, cloud };
        await runSpecs({ engine, specs, stack: specStack(stack), executors, scope, results: capabilities });
        results.push({ check: label, status: "passed" });
      } catch (error) {
        results.push({ check: label, status: "failed", error: String(error?.message ?? error) });
        process.stderr.write(`${label} FAILED: ${error?.message ?? error}\n`);
      }
      for (const spec of capabilities) {
        const count = (status) => spec.probes.filter((probe) => probe.status === status).length;
        table.push(`| ${spec.capability} | ${spec.stack} | ${cloud} | ${spec.status} | ${count("passed")} passed, ${count("failed")} failed, ${count("pending")} pending |`);
      }
    }
  }
  if (table.length) log(`\n| Capability | Stack | Cloud | Spec | Probes |\n| --- | --- | --- | --- | --- |\n${table.join("\n")}`);
}

function parseArgs(args) {
  const options = { kubernetes: false, terraform: false, specs: false, tflint: true, checkov: true, clouds: CLOUDS, stacks: STACKS, out: undefined, keep: false };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--kubernetes" || argument === "--terraform" || argument === "--keep" || argument === "--specs") options[argument.slice(2)] = true;
    else if (argument === "--no-tflint") options.tflint = false;
    else if (argument === "--no-checkov") options.checkov = false;
    else if (argument === "--cloud") {
      options.clouds = (args[++index] ?? "").split(",").filter(Boolean);
      for (const cloud of options.clouds) if (!CLOUDS.includes(cloud)) usage(`unknown cloud "${cloud}"`);
    } else if (argument === "--stack") {
      // The 1.x names (go-gin, python-django) are accepted too.
      options.stacks = (args[++index] ?? "").split(",").filter(Boolean)
        .map((stack) => ({ "go-gin": "gin", "python-django": "django" })[stack] ?? stack);
      for (const stack of options.stacks) if (!STACKS.includes(stack)) usage(`unknown stack "${stack}"`);
    } else if (argument === "--out") options.out = args[++index];
    else usage(`unknown argument "${argument}"`);
  }
  if (!options.kubernetes && !options.terraform && !options.specs) {
    options.kubernetes = true;
    options.terraform = true;
  }
  return options;
}

function usage(message) {
  process.stderr.write(`${message}\nUsage: node scripts/runtime/infra.mjs [--kubernetes] [--terraform] [--specs] [--cloud aws,azure,gcp] [--stack express,gin,django] [--no-tflint] [--no-checkov] [--out DIR] [--keep]\n`);
  process.exit(2);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const cli = loadCli();
  const root = options.out ? path.resolve(options.out) : await mkdtemp(path.join(os.tmpdir(), "praxis-infra-"));
  await mkdir(root, { recursive: true });
  const results = [];
  if (options.kubernetes) await checkKubernetes(cli, root, options, results);
  if (options.terraform) await checkTerraform(cli, root, options.clouds, options, results);
  if (options.specs) await checkSpecs(cli, root, options, results);
  log("\n| Check | Result |\n| --- | --- |");
  for (const result of results) log(`| ${result.check} | ${result.status} |`);
  const failed = results.some((result) => result.status !== "passed");
  if (!failed && !options.keep && !options.out) await rm(root, { recursive: true, force: true });
  else log(`Generated projects kept in ${root}`);
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
