#!/usr/bin/env node

// Validates the Kubernetes manifests and Terraform that Praxis Pro generates.
//
//   node scripts/runtime/infra.mjs [--kubernetes] [--terraform] [--cloud aws,azure,gcp]
//                                  [--no-tflint] [--out DIR] [--keep]
//
// Kubernetes: `kubectl kustomize k8s/base` (or `kustomize build`) piped to
// kubeconform -strict against the pinned Kubernetes version's schemas. Custom
// resources are validated against the community CRD catalog when it has a
// schema; only the kinds listed in SKIPPED_KINDS are skipped.
//
// Terraform: per cloud, `terraform fmt -check`, `terraform init -backend=false`,
// `terraform validate`, then tflint with that cloud's ruleset (errors fail,
// warnings are printed).
//
// Each check runs for the smallest profile that writes the files and for the
// all-capability profile, which adds the optional manifests and .tf files.

import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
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

async function generate(cli, root, name, stack, requested, cloud) {
  return cli.generateProject({
    schemaVersion: 3,
    name,
    projectType: "pro-backend",
    pro: {
      stack,
      requestedCapabilities: requested,
      resolvedCapabilities: cli.pro.resolveProCapabilities(requested),
      ...(cloud ? { cloud } : {}),
    },
    installDependencies: false,
    initializeGit: false,
  }, { cwd: root, templatesRoot: path.join(cliRoot, "templates") });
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

async function checkKubernetes(cli, root, results) {
  for (const stack of ["go-gin", "python-django"]) {
    // The cloud changes the secret store and storage classes, so the full profile runs once per cloud.
    const profiles = [["kubernetes", ["kubernetes"], undefined], ...CLOUDS.map((cloud) => [`all-${cloud}`, [...cli.pro.proCapabilities], cloud])];
    for (const [profile, requested, cloud] of profiles) {
      const label = `kubernetes ${stack} ${profile}`;
      try {
        const name = `k8s-${stack === "go-gin" ? "go" : "django"}-${profile}`;
        const project = await generate(cli, root, name, stack, requested, cloud);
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
        results.push({ check: label, status: "passed" });
      } catch (error) {
        results.push({ check: label, status: "failed", error: String(error?.message ?? error) });
        process.stderr.write(`${label} FAILED: ${error?.message ?? error}\n`);
      }
    }
  }
}

async function checkTerraform(cli, root, clouds, options, results) {
  const pluginCache = path.join(os.tmpdir(), "praxis-terraform-plugin-cache");
  await mkdir(pluginCache, { recursive: true });
  const env = { TF_PLUGIN_CACHE_DIR: process.env.TF_PLUGIN_CACHE_DIR ?? pluginCache, TF_IN_AUTOMATION: "1", CHECKPOINT_DISABLE: "1" };
  for (const cloud of clouds) {
    for (const [profile, requested] of [["terraform", ["terraform"]], ["all", [...cli.pro.proCapabilities]]]) {
      const label = `terraform ${cloud} ${profile}`;
      try {
        const project = await generate(cli, root, `tf-${cloud}-${profile}`, "go-gin", requested, cloud);
        const directory = path.join(project, "infra/terraform");
        const step = (name, executable, args) => {
          log(`\n--- ${label}: ${name}`);
          return run(executable, args, { cwd: directory, env, timeout: 15 * 60_000 });
        };
        await step("terraform fmt -check", "terraform", ["fmt", "-check", "-diff", "-recursive"]);
        await step("terraform init -backend=false", "terraform", ["init", "-backend=false", "-input=false", "-no-color"]);
        await step("terraform validate", "terraform", ["validate", "-no-color"]);
        if (options.tflint) {
          const config = path.join(root, `tflint-${cloud}.hcl`);
          await writeFile(config, tflintConfig(cloud));
          await step("tflint --init", "tflint", ["--init", "--config", config]);
          // Errors fail the check; warnings (such as an unused variable) are printed for review.
          await step("tflint", "tflint", ["--config", config, "--format", "compact", "--minimum-failure-severity", "error"]);
        }
        results.push({ check: label, status: "passed" });
      } catch (error) {
        results.push({ check: label, status: "failed", error: String(error?.message ?? error) });
        process.stderr.write(`${label} FAILED: ${error?.message ?? error}\n`);
      }
    }
  }
}

function parseArgs(args) {
  const options = { kubernetes: false, terraform: false, tflint: true, clouds: CLOUDS, out: undefined, keep: false };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--kubernetes" || argument === "--terraform" || argument === "--keep") options[argument.slice(2)] = true;
    else if (argument === "--no-tflint") options.tflint = false;
    else if (argument === "--cloud") {
      options.clouds = (args[++index] ?? "").split(",").filter(Boolean);
      for (const cloud of options.clouds) if (!CLOUDS.includes(cloud)) usage(`unknown cloud "${cloud}"`);
    } else if (argument === "--out") options.out = args[++index];
    else usage(`unknown argument "${argument}"`);
  }
  if (!options.kubernetes && !options.terraform) {
    options.kubernetes = true;
    options.terraform = true;
  }
  return options;
}

function usage(message) {
  process.stderr.write(`${message}\nUsage: node scripts/runtime/infra.mjs [--kubernetes] [--terraform] [--cloud aws,azure,gcp] [--no-tflint] [--out DIR] [--keep]\n`);
  process.exit(2);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const cli = loadCli();
  const root = options.out ? path.resolve(options.out) : await mkdtemp(path.join(os.tmpdir(), "praxis-infra-"));
  await mkdir(root, { recursive: true });
  const results = [];
  if (options.kubernetes) await checkKubernetes(cli, root, results);
  if (options.terraform) await checkTerraform(cli, root, options.clouds, options, results);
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
