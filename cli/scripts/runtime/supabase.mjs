#!/usr/bin/env node

// Runtime targets for Supabase projects (phase 4). Each target generates a
// project with the built CLI, installs its dependencies (the pinned Supabase CLI
// and Deno), optionally runs feature generators, and then runs the project's
// own `praxiflow verify --json`: Deno checks, a local stack on free ports
// (supabase start --workdir on a copy), pgTAP, db lint, the generated types,
// the Edge Functions, the rate-limit and idempotency probes and the capability
// specs' Supabase probes. The same engine `praxiflow verify` uses, so a target
// passes exactly when verify does.
//
//   node scripts/runtime/supabase.mjs --list
//   node scripts/runtime/supabase.mjs --target supabase-capabilities [--keep] [--json FILE]
//
// Needs Docker. Set PRAXIS_RUNTIME_LABEL to prefix the stacks' project ids.

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { capture, cliRoot, log } from "./lib.mjs";

const require = createRequire(import.meta.url);

/** Every capability that applies on Supabase, requested directly (social and fine-grained come through auth). */
export const SUPABASE_REQUESTABLE = [
  "background-jobs", "scheduled-jobs", "email-tasks", "object-storage", "search", "realtime", "feature-flags",
  "seed-data", "sentry", "synthetic-monitoring", "load-testing", "compliance-audit",
];

const base = (name, backend = {}, extra = {}) => ({
  schemaVersion: 4,
  name,
  shape: "backend",
  packageManager: "npm",
  installDependencies: false,
  initializeGit: false,
  backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" }, ...backend },
  ...extra,
});

export const SUPABASE_TARGETS = [
  { id: "supabase-backend", description: "a fresh backend-only project", config: base("sb-fresh") },
  {
    id: "supabase-vite",
    description: "a fresh full-stack project with a Vite React frontend",
    config: base("sb-vite", {}, { shape: "fullstack", frontend: { framework: "vite", language: "typescript" } }),
  },
  {
    id: "supabase-generators",
    description: "add resource, add function --auth (every mode), add rpc, add migration, add job, then verify",
    config: base("sb-generators", { capabilities: { requested: ["scheduled-jobs"] } }),
    generators: [
      ["resource", "notes", "--fields", "title:string,body:text?,pinned:boolean"],
      ["function", "notes_webhook", "--auth", "webhook"],
      ["function", "notes_user", "--auth", "user"],
      ["function", "notes_hook", "--auth", "hook"],
      ["function", "notes_public", "--auth", "public"],
      ["function", "notes_operator", "--auth", "operator"],
      ["resource", "comments", "--fields", "body:text,noteId:ref(notes)"],
      ["rpc", "close_note", "--role", "authenticated"],
      ["rpc", "recompute", "--role", "service_role"],
      ["migration", "add_note_status"],
      ["job", "purge_old", "--schedule", "0 3 * * *"],
    ],
  },
  {
    id: "supabase-capabilities",
    description: "every capability that applies on Supabase, with social and fine-grained auth",
    config: base("sb-capabilities", { auth: { provider: "platform", social: true, fineGrained: true }, capabilities: { requested: SUPABASE_REQUESTABLE } }),
  },
  {
    id: "supabase-clerk-next",
    description: "Clerk (third-party auth) with a Next.js frontend",
    config: base("sb-clerk", { auth: { provider: "clerk" }, capabilities: { requested: ["background-jobs", "compliance-audit"] } }, {
      shape: "fullstack",
      frontend: { framework: "next", language: "typescript" },
    }),
    generators: [["resource", "notes", "--fields", "title:string"], ["rpc", "close_note", "--role", "authenticated"]],
  },
];

function loadCli() {
  try {
    return { generateProject: require(path.join(cliRoot, "dist/generator/generate.js")).generateProject };
  } catch {
    throw new Error("Build the CLI first: npm run build in cli/ (or npm run build:cli at the repository root).");
  }
}

async function runTarget(target, root, cli) {
  const result = { target: target.id, status: "passed", steps: [], capabilities: [] };
  const started = Date.now();
  const praxiflow = path.join(cliRoot, "dist", "index.js");
  try {
    const project = await cli.generateProject(target.config, { cwd: path.join(root, target.id), templatesRoot: path.join(cliRoot, "templates") });
    const install = await capture("npm", ["install", "--no-audit", "--no-fund"], { cwd: project, timeout: 15 * 60_000 });
    if (install.code !== 0) throw new Error(`npm install failed:\n${install.output.slice(-2000)}`);
    for (const args of target.generators ?? []) {
      const generated = await capture(process.execPath, [praxiflow, "add", ...args, "--json"], { cwd: project, timeout: 20 * 60_000 });
      result.steps.push({ name: `praxiflow add ${args.join(" ")}`, status: generated.code === 0 ? "passed" : "failed" });
      if (generated.code !== 0) throw new Error(`praxiflow add ${args.join(" ")} exited ${generated.code}:\n${generated.output.slice(-2000)}`);
    }
    const verified = await capture(process.execPath, [praxiflow, "verify", "--json"], { cwd: project, timeout: 60 * 60_000 });
    let report;
    try {
      report = JSON.parse(verified.output.slice(verified.output.indexOf("{")));
    } catch {
      throw new Error(`praxiflow verify printed no JSON report (exit ${verified.code}):\n${verified.output.slice(-2000)}`);
    }
    for (const step of report.steps) {
      result.steps.push({ name: step.id, status: step.ok ? "passed" : "failed", seconds: Math.round(step.durationMs / 1000) });
      if (!step.ok) for (const finding of step.findings) log(`  ${step.id}: ${finding.rule} ${finding.file ?? ""}${finding.line ? `:${finding.line}` : ""} ${finding.message.slice(0, 600)}`);
    }
    const record = JSON.parse(await readFile(path.join(project, "praxis.architecture.json"), "utf8"));
    const probes = report.steps.find((step) => step.id === "runtime.probes");
    for (const capability of record.capabilities ?? []) {
      const failed = (probes?.findings ?? []).some((finding) => finding.rule === `probe/${capability}`);
      result.capabilities.push({ capability, status: probes ? (failed ? "failed" : "passed") : "not run" });
    }
    if (!report.ok) throw new Error("praxiflow verify found problems");
  } catch (error) {
    result.status = "failed";
    result.error = String(error?.message ?? error).slice(0, 4000);
    process.stderr.write(`\n${target.id} FAILED: ${result.error}\n`);
  }
  result.seconds = Math.round((Date.now() - started) / 1000);
  return result;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--list")) {
    for (const target of SUPABASE_TARGETS) log(`${target.id.padEnd(26)} ${target.description}`);
    return;
  }
  const at = args.indexOf("--target");
  const ids = at >= 0 ? args[at + 1].split(",") : SUPABASE_TARGETS.map((target) => target.id);
  const targets = ids.map((id) => SUPABASE_TARGETS.find((target) => target.id === id) ?? (() => {
    process.stderr.write(`unknown target "${id}"; see --list\n`);
    process.exit(2);
  })());
  const jsonAt = args.indexOf("--json");
  const cli = loadCli();
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-runtime-supabase-"));
  await mkdir(root, { recursive: true });
  const results = [];
  for (const target of targets) {
    log(`\n=== ${target.id}: ${target.description}`);
    results.push(await runTarget(target, root, cli));
  }
  const rows = results.flatMap((result) => result.capabilities.map((item) => `| ${item.capability} | supabase | ${result.target} | ${item.status} |`));
  if (rows.length) log(`\n| Capability | Stack | Target | Spec |\n| --- | --- | --- | --- |\n${rows.join("\n")}`);
  log("\n| Target | Result | Seconds | Failed step |\n| --- | --- | --- | --- |");
  for (const result of results) log(`| ${result.target} | ${result.status} | ${result.seconds} | ${result.steps.find((step) => step.status === "failed")?.name ?? ""} |`);
  if (jsonAt >= 0) await writeFile(args[jsonAt + 1], `${JSON.stringify(results, null, 2)}\n`);
  if (!args.includes("--keep") && results.every((result) => result.status === "passed")) await rm(root, { recursive: true, force: true });
  else log(`Generated projects kept in ${root}`);
  if (results.some((result) => result.status !== "passed")) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
