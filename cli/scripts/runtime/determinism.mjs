#!/usr/bin/env node

// Asserts that the same configuration always produces byte-identical output.
//
//   node scripts/runtime/determinism.mjs [--out DIR] [--keep]
//
// Each configuration is generated twice with the built CLI, in separate child
// processes with different parent directories, working directories, time
// zones and locales. Every file's path, bytes and executable bit must match.
// Teammates on the same Praxis version get the same project; `praxiflow diff`
// style comparisons rely on it.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cliRoot, compareFingerprints, fingerprint, log } from "./lib.mjs";

const require = createRequire(import.meta.url);

export const DETERMINISM_CONFIGS = {
  "flow-fullstack": {
    projectType: "fullstack", language: "typescript", packageManager: "npm",
    frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "template", style: "alpina" } },
    backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "redis" },
    deployment: ["docker", "vercel", "render"],
  },
  // Yarn's full-stack images and CI carry the workspace lockfile checks; Bun's
  // root package.json carries the preinstall guard.
  "flow-fullstack-yarn": {
    projectType: "fullstack", language: "typescript", packageManager: "yarn",
    frontend: { framework: "vite", styling: "tailwind-shadcn", ui: { mode: "starter" } },
    backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
    deployment: ["docker", "render", "netlify"],
  },
  "flow-fullstack-bun": {
    projectType: "fullstack", language: "typescript", packageManager: "bun",
    frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
    backend: { framework: "express", database: "mongo", auth: "none", cache: "none" },
    deployment: ["docker", "railway"],
  },
  "flow-vite-hero": {
    projectType: "frontend", language: "javascript", packageManager: "pnpm",
    frontend: { framework: "vite", styling: "tailwind-shadcn", ui: { mode: "template", style: "nocturne" } },
    deployment: ["docker"],
  },
  "flow-backend-mongo": {
    projectType: "backend", language: "javascript", packageManager: "yarn",
    backend: { framework: "express", database: "mongo", auth: "clerk", cache: "memcached" },
    deployment: ["docker", "railway"],
  },
  "flow-angular": {
    projectType: "frontend", language: "typescript", packageManager: "bun",
    frontend: { framework: "angular", styling: "tailwind-shadcn", ui: { mode: "starter" } },
    deployment: ["netlify"],
  },
  "pro-go-all": { projectType: "pro-backend", stack: "go-gin", profile: "all", cloud: "azure" },
  "pro-django-all": { projectType: "pro-backend", stack: "python-django", profile: "all", cloud: "aws" },
  "pro-django-minimal": { projectType: "pro-backend", stack: "python-django", profile: "minimal" },
  // Serverless backends are schema version 4 records: the platform folder at the
  // root, the workspace root the platform template writes, foundation.core.
  "serverless-supabase-backend": {
    shape: "backend", packageManager: "pnpm",
    backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" } },
  },
  "serverless-supabase-next": {
    shape: "fullstack", packageManager: "npm",
    backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" } },
    frontend: { framework: "next", ui: { mode: "template", style: "alpina" }, deployment: ["vercel"] },
  },
  "serverless-convex-backend": {
    shape: "backend", packageManager: "bun",
    backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } },
  },
  "serverless-convex-vite": {
    shape: "fullstack", packageManager: "yarn",
    backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" }, environments: ["dev", "prod", "preview"] },
    frontend: { framework: "vite", deployment: ["netlify"] },
  },
  // Django and Gin beside a frontend (phase 5): the polyglot workspace root, the typed
  // client written from the contract, Compose with the frontend, the deploy files.
  "fullstack-django-next": {
    shape: "fullstack", packageManager: "npm",
    backend: {
      architecture: "server", stack: "django", auth: { provider: "jwt" },
      capabilities: { requested: ["redis-cache", "background-jobs", "scheduled-jobs", "prometheus"] },
      deployment: ["docker", "railway", "render"],
    },
    frontend: { framework: "next", ui: { mode: "starter" }, deployment: ["vercel"] },
  },
  "fullstack-gin-vite": {
    shape: "fullstack", packageManager: "pnpm",
    backend: {
      architecture: "server", stack: "gin", auth: { provider: "jwt" },
      capabilities: { requested: ["redis-cache", "background-jobs", "nginx"] },
      deployment: ["docker", "render"],
    },
    frontend: { framework: "vite", ui: { mode: "starter" }, deployment: ["netlify"] },
  },
  // Express with the integration capabilities, whose entries patch the composition root,
  // config, Compose, CI, OpenAPI and the contract test.
  "express-integrations": {
    shape: "backend", packageManager: "npm",
    backend: {
      architecture: "server", stack: "express", auth: { provider: "jwt" },
      capabilities: { requested: ["object-storage", "search", "realtime", "kafka", "feature-flags"] },
    },
  },
};

function configFor(id) {
  const base = { schemaVersion: 3, name: "same-app", installDependencies: false, initializeGit: false };
  const config = DETERMINISM_CONFIGS[id];
  if (config.shape) return { ...base, ...config, schemaVersion: 4 };
  if (config.projectType !== "pro-backend") return { ...base, ...config };
  const pro = require(path.join(cliRoot, "dist/config/pro.js"));
  const requested = config.profile === "all" ? [...pro.proCapabilities] : [];
  return {
    ...base,
    projectType: "pro-backend",
    pro: {
      stack: config.stack,
      requestedCapabilities: requested,
      resolvedCapabilities: pro.resolveProCapabilities(requested),
      ...(config.cloud ? { cloud: config.cloud } : {}),
    },
  };
}

async function generateChild(id, parent) {
  const { generateProject } = require(path.join(cliRoot, "dist/generator/generate.js"));
  const destination = await generateProject(configFor(id), { cwd: parent, templatesRoot: path.join(cliRoot, "templates") });
  // spec 11.3: praxiflow sync is deterministic too. A project with an
  // architecture record gets a feature folder where its record keeps features
  // (src/modules on Express, convex/ on Convex, supabase/functions on
  // Supabase) and is synced, so its record, agent files and fingerprints are
  // compared after sync.
  const recordFile = path.join(destination, "praxis.architecture.json");
  if (existsSync(recordFile)) {
    const { root, moduleRules } = JSON.parse(readFileSync(recordFile, "utf8"));
    const feature = path.join(destination, root, ...moduleRules.root.split("/"), "orders");
    mkdirSync(feature, { recursive: true });
    writeFileSync(path.join(feature, moduleRules.publicEntry || "index.ts"), "export const orders = {};\n");
    const { runSync } = require(path.join(cliRoot, "dist/lifecycle/sync.js"));
    const report = await runSync({ cwd: destination });
    if (!report.written) throw new Error(`${id}: sync wrote nothing after a feature folder was added`);
  }
  process.stdout.write(`${destination}\n`);
}

function generateIn(id, parent, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--generate", id, parent], {
      cwd: os.tmpdir(), env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "inherit"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.once("error", reject);
    child.once("close", (code) => code === 0
      ? resolve(output.trim().split("\n").pop())
      : reject(new Error(`generating ${id} exited with ${code}`)));
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--generate") return generateChild(args[1], args[2]);
  const outIndex = args.indexOf("--out");
  const root = outIndex === -1 ? await mkdtemp(path.join(os.tmpdir(), "praxis-determinism-")) : path.resolve(args[outIndex + 1]);
  await mkdir(root, { recursive: true });
  const failures = [];
  for (const id of Object.keys(DETERMINISM_CONFIGS)) {
    const first = path.join(root, id, "a");
    const second = path.join(root, id, "nested", "elsewhere", "b");
    await mkdir(first, { recursive: true });
    await mkdir(second, { recursive: true });
    const one = await generateIn(id, first, { TZ: "UTC", LANG: "C", LC_ALL: "C" });
    const two = await generateIn(id, second, { TZ: "Pacific/Kiritimati", LANG: "tr_TR.UTF-8", LC_ALL: "tr_TR.UTF-8" });
    const left = await fingerprint(one);
    const differences = compareFingerprints(left, await fingerprint(two));
    if (differences.length) {
      failures.push(id);
      process.stderr.write(`${id}: output differs between two runs of the same config\n  ${differences.slice(0, 20).join("\n  ")}\n`);
    } else {
      log(`${id}: ${left.length} files byte-identical across both runs`);
    }
  }
  if (failures.length) {
    log(`Generated projects kept in ${root}`);
    process.exitCode = 1;
  } else if (!args.includes("--keep") && outIndex === -1) {
    await rm(root, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
