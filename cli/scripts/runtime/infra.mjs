#!/usr/bin/env node

// Validates the Kubernetes manifests and Terraform that Praxis Pro generates.
//
//   node scripts/runtime/infra.mjs [--kubernetes] [--terraform] [--cloud aws,azure,gcp]
//                                  [--no-tflint] [--no-checkov] [--out DIR] [--keep]
//
// Kubernetes: `kubectl kustomize k8s/base` (or `kustomize build`) piped to
// kubeconform -strict against the pinned Kubernetes version's schemas. Custom
// resources are validated against the community CRD catalog when it has a
// schema; only the kinds listed in SKIPPED_KINDS are skipped. Then Checkov
// scans the rendered manifests and k8s/tools.
//
// Terraform: per cloud, `terraform fmt -check`, Checkov, `terraform init
// -backend=false`, `terraform validate`, then tflint with that cloud's ruleset
// (errors and warnings fail).
//
// Checkov fails on any finding that CHECKOV_ACCEPTED does not list with a reason.
//
// Each check runs for the smallest profile that writes the files and for the
// all-capability profile, which adds the optional manifests and .tf files.

import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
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

/** The Checkov release CI installs (pip install checkov==CHECKOV_VERSION). */
export const CHECKOV_VERSION = "3.4.15";

const PRAXIS_IMAGE = ["api", "worker", "scheduler", "seed"];
const THIRD_PARTY_IMAGE_USERS = ["nginx", "postgres", "redis", "elasticsearch", "object-storage", "log-forwarder", "load-test"];

/**
 * Checkov findings accepted in generated Kubernetes manifests and Terraform, each
 * with its reason. Any other failed check fails the run, so a template change
 * that weakens the output is caught. `resources` limits an entry to the named
 * resources (the last part of Checkov's resource id). docs/testing.md lists these.
 */
export const CHECKOV_ACCEPTED = {
  // Kubernetes
  CKV2_K8S_6: { reason: "Only the API gets a NetworkPolicy; the in-cluster datastores and tools are stand-ins for managed services, and their policies depend on which ones a team keeps and on its CNI." },
  CKV_K8S_14: { reason: "praxis-api is a placeholder image (newTag: latest) that the release pipeline replaces with `kustomize edit set image` and a digest.", resources: PRAXIS_IMAGE },
  CKV_K8S_15: { reason: "Images are pinned to versions (digests at release time, CKV_K8S_43); imagePullPolicy Always only adds a registry round trip per start." },
  CKV_K8S_22: { reason: "PostgreSQL, Redis and Elasticsearch write sockets, temp files and keystores outside their data volume.", resources: ["postgres", "redis", "elasticsearch"] },
  CKV_K8S_23: { reason: "The log forwarder runs as root, with no capabilities and a read-only root, to read node log files.", resources: ["log-forwarder"] },
  CKV_K8S_35: { reason: "Generated applications read configuration from environment variables (twelve-factor); values still come from the praxis-secrets Secret." },
  CKV_K8S_40: { reason: "Third-party images keep the user their image runs as (nginx 101, postgres 70, redis 999, Elasticsearch 1000, ...), so their files stay readable; Praxis images run as 65532 or 10001.", resources: THIRD_PARTY_IMAGE_USERS },
  CKV_K8S_43: { reason: "Templates pin image versions; immutable digests are applied per release (see k8s/README.md)." },
  CKV_K8S_8: { reason: "Workers, the scheduler and the log forwarder serve no HTTP; Kubernetes restarts them when the process exits.", resources: ["worker", "scheduler", "log-forwarder"] },
  CKV_K8S_9: { reason: "Workers, the scheduler and the log forwarder receive no Service traffic, so readiness does not apply.", resources: ["worker", "scheduler", "log-forwarder"] },

  // Terraform: logging, replication and monitoring that cost money and are a team's choice
  CKV2_AWS_11: { reason: "VPC flow logs are a cost/retention decision; enable them in the landing zone." },
  CKV2_AWS_30: { reason: "PostgreSQL query logging can record personal data; enable it deliberately." },
  CKV2_AWS_31: { reason: "WAF logging needs a Firehose or log bucket that the landing zone owns." },
  CKV2_AWS_62: { reason: "The bucket has no consumer for event notifications." },
  CKV_AWS_18: { reason: "S3 access logs need a separate log bucket that the landing zone owns." },
  CKV_AWS_118: { reason: "RDS enhanced monitoring needs an IAM role and costs extra; Performance Insights is on." },
  CKV_AWS_129: { reason: "RDS log exports are a cost/retention decision." },
  CKV_AWS_144: { reason: "Cross-region copies come from the disaster-recovery capability (backups), not bucket replication." },
  CKV2_AZURE_21: { reason: "Storage analytics logging is a cost/retention decision." },
  CKV_AZURE_33: { reason: "Queue service logging: the accounts hold no queues." },
  CKV_AZURE_206: { reason: "The Redis persistence account keeps zone-redundant (ZRS) copies; geo-replication is a cost decision.", resources: ["cache"] },
  CKV_AZURE_136: { reason: "Geo-redundant PostgreSQL backups come with the disaster-recovery capability." },
  CKV_AZURE_165: { reason: "Registry geo-replication needs a Premium registry; add it with a second region." },
  CKV_GCP_26: { reason: "VPC flow logs are a cost/retention decision." },
  CKV_GCP_62: { reason: "Bucket access logs need a log bucket that the landing zone owns." },
  CKV2_GCP_13: { reason: "Per-statement duration logging is verbose and can record data; Query Insights is on." },
  CKV_GCP_108: { reason: "Query Insights records client addresses only when asked (record_client_address = false by choice)." },
  CKV_GCP_109: { reason: "Cloud SQL's default log levels are kept." },
  CKV_GCP_110: { reason: "pgAudit needs the extension and an audit policy per application." },
  CKV_GCP_111: { reason: "Statement logging can record personal data; enable it deliberately." },
  CKV_GCP_137: { reason: "Cloud SQL's default error verbosity is kept." },
  CKV_GCP_145: { reason: "Statement logging can record personal data; enable it deliberately." },

  // Terraform: customer-managed keys and key policies
  CKV2_AWS_64: { reason: "The KMS keys use AWS's default key policy (account root); attach a custom policy in the landing zone." },
  CKV_AWS_191: { reason: "ElastiCache is encrypted at rest with the AWS-managed key." },
  CKV_AWS_354: { reason: "Performance Insights uses the AWS-managed key." },
  CKV2_AZURE_1: { reason: "Storage uses Microsoft-managed keys with infrastructure encryption; customer-managed keys need a Key Vault key lifecycle." },
  CKV_AZURE_117: { reason: "AKS disk encryption sets need a customer-managed key lifecycle." },
  CKV_GCP_84: { reason: "Artifact Registry uses Google-managed encryption." },

  // Terraform: reachability that operators and CI need
  CKV_AWS_38: { reason: "The EKS API endpoint is public so CI can deploy; restrict public_access_cidrs to your runners and offices." },
  CKV_AWS_39: { reason: "The EKS API endpoint is public so CI can deploy; restrict public_access_cidrs to your runners and offices." },
  CKV_AZURE_6: { reason: "The AKS API endpoint is public so CI can deploy; set authorized IP ranges for your runners and offices." },
  CKV_AZURE_115: { reason: "A private AKS cluster needs a jump host or private runners." },
  CKV_AZURE_109: { reason: "Key Vault network rules depend on where operators and CI run." },
  CKV2_AZURE_32: { reason: "Private endpoints need private DNS zones that the landing zone owns." },
  CKV2_AZURE_33: { reason: "Private endpoints need private DNS zones that the landing zone owns; public network access is disabled." },
  CKV2_AZURE_57: { reason: "PostgreSQL uses VNet integration (a delegated subnet) instead of a private endpoint." },
  CKV2_AZURE_31: { reason: "AKS manages the node subnet's security groups; the PostgreSQL subnet is delegated." },
  CKV2_GCP_18: { reason: "GKE creates the firewall rules its nodes need; add organisation rules in the landing zone." },

  // Terraform: credentials and features that need an operational process
  CKV2_AWS_57: { reason: "Rotating the database secret needs a rotation Lambda tied to the application's connection handling." },
  CKV_AWS_31: { reason: "In-transit encryption is on; a Redis AUTH token needs secret delivery to every client." },
  CKV_AWS_161: { reason: "Applications authenticate to PostgreSQL with the generated password from Secrets Manager." },
  CKV_AZURE_41: { reason: "The database password secret is rotated by process, not by expiry." },
  CKV2_AZURE_38: { reason: "The Redis persistence account is rewritten by Redis; soft delete would keep every snapshot.", resources: ["cache"] },
  CKV2_AZURE_40: { reason: "Azure Cache for Redis persistence authenticates to its storage account with a shared key.", resources: ["cache"] },
  CKV2_AZURE_41: { reason: "Azure Cache for Redis persistence authenticates to its storage account with a shared key.", resources: ["cache"] },
  CKV_AZURE_116: { reason: "The Azure Policy add-on needs organisation policy assignments." },
  CKV_AZURE_164: { reason: "Content trust needs a Premium registry and signing keys." },
  CKV_AZURE_166: { reason: "Image quarantine needs a Premium registry and a scanner." },
  CKV_AZURE_167: { reason: "Retention of untagged manifests needs a Premium registry." },
  CKV_AZURE_237: { reason: "Dedicated data endpoints need a Premium registry." },
  CKV_AZURE_171: { reason: "Kubernetes upgrades follow the team's change process rather than an automatic channel." },
  CKV_AZURE_226: { reason: "Ephemeral OS disks depend on the VM size's cache." },
  CKV_AZURE_227: { reason: "Host encryption needs the EncryptionAtHost feature registered on the subscription." },
  CKV_AZURE_232: { reason: "One system node pool runs everything at this size; add a user pool and taints when it grows." },
  CKV_AZURE_43: { reason: "Storage account names are built from the project name and trimmed to 24 characters; Checkov cannot evaluate the expression." },
  CKV_GCP_6: { reason: "Cloud SQL requires encrypted connections (ssl_mode ENCRYPTED_ONLY); Checkov only accepts client-certificate mode." },
  CKV_GCP_65: { reason: "Google Groups for RBAC need a Workspace domain." },
  CKV_GCP_66: { reason: "Binary Authorization needs attestors and a signing pipeline." },
  CKV_GCP_69: { reason: "The GKE metadata server is enabled on the node pool (workload_metadata_config), which Checkov does not read." },
  CKV_GCP_79: { reason: "PostgreSQL 17 is the version the generated application is tested with." },
  CKV_AWS_394: { reason: "Two zones are taken from the region's available zones; pinning zone ids is a landing-zone choice." },
};

/** Failed Checkov checks (from a JSON report) that CHECKOV_ACCEPTED does not cover. */
export function unacceptedFindings(report, accepted = CHECKOV_ACCEPTED) {
  const blocks = Array.isArray(report) ? report : [report];
  const findings = [];
  for (const block of blocks) {
    for (const failed of block?.results?.failed_checks ?? []) {
      const entry = accepted[failed.check_id];
      const name = String(failed.resource).split(".").at(-1);
      if (entry && (!entry.resources || entry.resources.includes(name))) continue;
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

async function checkKubernetes(cli, root, options, results) {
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
        if (options.checkov) {
          // Checkov reads the rendered output, so the Kustomize namespace and labels count.
          log(`\n--- ${label}: checkov (rendered k8s/base and k8s/tools)`);
          const scan = path.join(root, `${name}.checkov`);
          await rm(scan, { recursive: true, force: true });
          await mkdir(scan, { recursive: true });
          for (const file of files) await copyFile(file, path.join(scan, path.basename(file)));
          await checkov(scan, "kubernetes", path.join(root, `${name}.checkov-report`));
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
        if (options.checkov) {
          // Before init, so the downloaded providers and modules are not scanned.
          log(`\n--- ${label}: checkov`);
          await checkov(directory, "terraform", path.join(root, `tf-${cloud}-${profile}.checkov-report`));
        }
        await step("terraform init -backend=false", "terraform", ["init", "-backend=false", "-input=false", "-no-color"]);
        await step("terraform validate", "terraform", ["validate", "-no-color"]);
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

function parseArgs(args) {
  const options = { kubernetes: false, terraform: false, tflint: true, checkov: true, clouds: CLOUDS, out: undefined, keep: false };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--kubernetes" || argument === "--terraform" || argument === "--keep") options[argument.slice(2)] = true;
    else if (argument === "--no-tflint") options.tflint = false;
    else if (argument === "--no-checkov") options.checkov = false;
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
  process.stderr.write(`${message}\nUsage: node scripts/runtime/infra.mjs [--kubernetes] [--terraform] [--cloud aws,azure,gcp] [--no-tflint] [--no-checkov] [--out DIR] [--keep]\n`);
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
