#!/usr/bin/env node

// Generates every Praxis Flow starter and Express backend with the built CLI,
// then audits (and optionally installs, lints, tests and builds) each output.
//
//   node scripts/flow/verify.mjs [--target ID[,ID]] [--out DIR] [--keep]
//                                [--audit-level LEVEL] [--install] [--lint]
//                                [--test] [--build] [--json FILE]
//
// Without --install the audit runs against a lockfile resolved with
// `npm install --package-lock-only`, which is fast enough for every pull request.

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const frontend = (framework, language) => ({
  id: `${framework}-${language === "typescript" ? "ts" : "js"}`,
  config: {
    projectType: "frontend",
    language,
    frontend: { framework, styling: "tailwind-shadcn", ui: { mode: "starter" } },
  },
});

const backend = (language, suffix = "", extras = {}) => ({
  id: `express-${language === "typescript" ? "ts" : "js"}${suffix}`,
  config: {
    projectType: "backend",
    language,
    backend: { framework: "express", database: "none", auth: "none", cache: "none", ...extras },
  },
});

export const TARGETS = [
  frontend("next", "typescript"),
  frontend("next", "javascript"),
  frontend("vite", "typescript"),
  frontend("vite", "javascript"),
  frontend("vue", "typescript"),
  frontend("vue", "javascript"),
  frontend("astro", "typescript"),
  frontend("astro", "javascript"),
  frontend("angular", "typescript"),
  backend("typescript"),
  backend("javascript"),
  // Every optional backend dependency, so their pins are audited too.
  backend("typescript", "-postgres", { database: "postgres", auth: "self-hosted", cache: "redis" }),
  backend("typescript", "-mongo", { database: "mongo", auth: "clerk", cache: "memcached" }),
  backend("javascript", "-supabase", { database: "postgres", auth: "supabase", cache: "none" }),
  {
    id: "fullstack-ts",
    config: {
      projectType: "fullstack",
      language: "typescript",
      frontend: frontend("next", "typescript").config.frontend,
      backend: backend("typescript").config.backend,
    },
  },
];

const LEVELS = ["info", "low", "moderate", "high", "critical"];

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const targets = options.target
    ? options.target.split(",").map((id) => TARGETS.find((item) => item.id === id) ?? usage(`unknown target "${id}"`))
    : TARGETS;

  const require = createRequire(import.meta.url);
  let generateProject;
  try {
    ({ generateProject } = require(path.join(cliRoot, "dist/generator/generate.js")));
  } catch {
    usage("build the CLI first (npm run build in cli/)");
  }

  const root = options.out
    ? path.resolve(options.out)
    : await mkdtemp(path.join(os.tmpdir(), "praxis-flow-verify-"));
  await mkdir(root, { recursive: true });

  const results = [];
  for (const target of targets) {
    const result = { target: target.id, steps: {}, vulnerabilities: undefined };
    results.push(result);
    const output = path.join(root, target.id);
    await rm(output, { recursive: true, force: true });
    await generateProject({
      schemaVersion: 1,
      name: target.id,
      deployment: [],
      packageManager: "npm",
      installDependencies: false,
      initializeGit: false,
      ...target.config,
    }, { cwd: root, templatesRoot: path.join(cliRoot, "templates") });

    const install = options.install
      ? ["install", "--no-audit", "--no-fund"]
      : ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"];
    if (!await step(result, "install", "npm", install, output)) {
      report(result);
      continue;
    }

    const metadata = parseAudit(await capture("npm", ["audit", "--json"], output));
    if (!metadata) {
      // A registry or network error must not read as "no vulnerabilities".
      result.steps.audit = "failed";
      process.stderr.write(`${target.id}: npm audit returned no report\n`);
    } else {
      result.vulnerabilities = Object.fromEntries(LEVELS.map((level) => [level, metadata[level] ?? 0]));
      const threshold = LEVELS.indexOf(options.auditLevel);
      result.steps.audit = LEVELS.slice(threshold).some((level) => result.vulnerabilities[level] > 0)
        ? "failed"
        : "passed";
    }

    // A full-stack frontend refuses to build without its public API URL (it is checked
    // at build time); give every framework's name a local address, as a host would.
    for (const key of ["NEXT_PUBLIC_API_URL", "VITE_API_URL", "PUBLIC_API_URL"]) {
      process.env[key] ??= "http://127.0.0.1:4000";
    }
    for (const script of ["lint", "test", "build"]) {
      if (!options[script]) continue;
      await step(result, script, "npm", ["run", script], output);
    }
    report(result);
  }

  if (options.json) await writeFile(options.json, `${JSON.stringify(results, null, 2)}\n`);
  printSummary(results);
  if (!options.keep && !options.out) await rm(root, { recursive: true, force: true });
  else process.stdout.write(`Generated projects kept in ${root}\n`);

  if (results.some((result) => Object.values(result.steps).includes("failed"))) {
    process.exitCode = 1;
  }
}

async function step(result, name, executable, args, cwd) {
  try {
    await run(executable, args, cwd);
    result.steps[name] = "passed";
    return true;
  } catch (error) {
    result.steps[name] = "failed";
    process.stderr.write(`${result.target}: ${name} failed: ${error.message}\n`);
    return false;
  }
}

export function parseAudit(output) {
  try {
    const vulnerabilities = JSON.parse(output).metadata?.vulnerabilities;
    return vulnerabilities && typeof vulnerabilities === "object" ? vulnerabilities : undefined;
  } catch {
    return undefined;
  }
}

function report(result) {
  const counts = LEVELS.slice(1).map((level) => `${level} ${result.vulnerabilities?.[level] ?? "-"}`).join(", ");
  const steps = Object.entries(result.steps).map(([name, state]) => `${name} ${state}`).join(", ");
  process.stdout.write(`${result.target}: ${steps} (${counts})\n`);
}

function printSummary(results) {
  process.stdout.write("\n| Target | critical | high | moderate | low | Steps |\n| --- | --- | --- | --- | --- | --- |\n");
  for (const result of results) {
    const v = result.vulnerabilities ?? {};
    const steps = Object.entries(result.steps).map(([name, state]) => `${name}: ${state}`).join(", ");
    process.stdout.write(`| ${result.target} | ${v.critical ?? "-"} | ${v.high ?? "-"} | ${v.moderate ?? "-"} | ${v.low ?? "-"} | ${steps} |\n`);
  }
}

function parseArgs(args) {
  const options = {
    install: false, lint: false, test: false, build: false, keep: false, auditLevel: "critical",
  };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (["--install", "--lint", "--test", "--build", "--keep"].includes(argument)) {
      options[argument.slice(2)] = true;
      continue;
    }
    if (["--target", "--out", "--json", "--audit-level"].includes(argument)) {
      const value = args[++index];
      if (!value) usage(`${argument} requires a value`);
      options[argument === "--audit-level" ? "auditLevel" : argument.slice(2)] = value;
      continue;
    }
    usage(`unknown argument "${argument}"`);
  }
  if (!LEVELS.includes(options.auditLevel)) usage(`--audit-level must be one of ${LEVELS.join(", ")}`);
  if ((options.lint || options.test || options.build) && !options.install) {
    usage("--lint, --test and --build require --install");
  }
  return options;
}

function usage(message) {
  process.stderr.write(`${message}\nUsage: node scripts/flow/verify.mjs [--target ID[,ID]] [--out DIR] [--keep] [--audit-level LEVEL] [--install [--lint] [--test] [--build]] [--json FILE]\nTargets: ${TARGETS.map(({ id }) => id).join(", ")}\n`);
  process.exit(2);
}

function run(executable, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
    child.once("error", reject);
    child.once("close", (code) => code === 0
      ? resolve()
      : reject(new Error(`${executable} ${args.join(" ")} exited with ${code}`)));
  });
}

function capture(executable, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, stdio: ["ignore", "pipe", "inherit"], shell: process.platform === "win32" });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.once("error", reject);
    // npm audit exits non-zero when it finds anything; the JSON is what counts.
    child.once("close", () => resolve(output));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
