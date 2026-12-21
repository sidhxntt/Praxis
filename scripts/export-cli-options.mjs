#!/usr/bin/env node
// Writes web/lib/cli-options.json from the built CLI's `praxiflow options --json`:
// every question, value, default, combination rule and capability group.
// The website's questionnaire reads only this file, so it cannot drift from the CLI.
//
//   npm run build:cli && npm run web:options          # regenerate
//   npm run build:cli && npm run web:options:check    # fail when the committed file differs
//
// Praxis 2.0 reshaped the catalog (schema version 4: shape, architecture,
// stack, platform). Until the website's questionnaire is rebuilt for one
// product (spec phase 6), this script writes a backward-compatible
// projection: the 1.x questionnaire's questions ("pro" for Django and Gin,
// Flow for Express and frontends), with 2.0's values. Every command the
// projection lets the website produce is one the 2.0 CLI accepts; the
// deprecated `--type pro` it still emits prints a one-line notice.
//
// cli/tests/cli/webQuestionnaire.test.ts makes the same comparison without a build.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "cli", "dist", "index.js");
const target = path.join(root, "web", "lib", "cli-options.json");
const relativeTarget = path.relative(root, target);

const FLOW = ["fullstack", "frontend", "backend"];
const WITH_FRONTEND = ["fullstack", "frontend"];
const WITH_BACKEND = ["fullstack", "backend"];

/** The 1.x-shaped catalog the website reads, built from the 2.0 `options --json` catalog. */
export function projectForWeb(catalog) {
  const byKey = new Map(catalog.questions.map((question) => [question.key, question]));
  const get = (key) => {
    const question = byKey.get(key);
    if (!question) throw new Error(`the CLI catalog has no question "${key}"`);
    return question;
  };
  const current = (question) => question.values.filter((value) => !value.deprecated);
  const shape = (question, appliesTo, values = current(question), extra = {}) => ({
    key: question.key,
    flag: question.flag,
    configPath: question.configPath,
    question: question.question,
    appliesTo,
    multiple: question.multiple,
    default: question.default,
    values: values.map(({ value, label, description }) => ({ value, label, description })),
    ...extra,
  });
  const type = get("type");
  const stack = get("stack");
  const capabilities = get("capabilities");
  const auth = get("auth");
  return {
    questions: [
      shape(type, [...FLOW, "pro"], [
        ...current(type),
        { value: "pro", label: "Django or Go backend", description: "A Django or Gin API: Docker Compose, CI, and optional Kubernetes and Terraform." },
      ]),
      shape(get("language"), WITH_FRONTEND),
      shape(get("framework"), WITH_FRONTEND),
      shape(get("styling"), WITH_FRONTEND),
      shape(get("ui"), WITH_FRONTEND),
      shape(get("backend"), WITH_BACKEND, get("backend").values, { default: "express" }),
      shape(get("database"), WITH_BACKEND),
      // Express takes no-auth, the built-in JWT accounts, Clerk or Supabase Auth.
      shape(auth, WITH_BACKEND, current(auth).filter((value) => value.value !== "platform"), { default: "jwt" }),
      // Express's one capability in this build, asked as the 1.x cache question.
      {
        key: "cache",
        flag: capabilities.flag,
        configPath: capabilities.configPath,
        question: "Cache",
        appliesTo: WITH_BACKEND,
        multiple: false,
        default: "none",
        values: [
          { value: "redis-cache", label: "Redis", description: "An in-memory cache for hot reads (capability redis-cache)." },
          { value: "none", label: "None", description: "No cache." },
        ],
      },
      shape(get("deploy"), FLOW),
      shape(get("packageManager"), FLOW),
      shape(stack, ["pro"], current(stack).filter((value) => value.value !== "express"), { default: "django" }),
      shape(capabilities, ["pro"]),
      shape(get("cloud"), ["pro"]),
    ],
    rules: catalog.rules,
    constraints: {
      typescriptOnlyFrameworks: catalog.constraints.typescriptOnlyFrameworks,
      heroFrameworks: catalog.constraints.heroFrameworks,
      // Every server backend has PostgreSQL, so no auth choice needs a database answer.
      authRequiresDatabase: [],
      deployRequires: catalog.constraints.deployRequires,
      cloudRequiredBy: catalog.constraints.cloudRequiredBy,
      capabilityImplications: catalog.constraints.capabilityImplications,
      recommendedCapabilities: catalog.constraints.recommendedCapabilities,
      clusterOnlyRecommended: catalog.constraints.clusterOnlyRecommended,
    },
    capabilityGroups: catalog.capabilityGroups,
  };
}

/** The file's text: two-space JSON with a trailing newline, as before. */
export function formatWebOptions(catalog) {
  return `${JSON.stringify(projectForWeb(catalog), null, 2)}\n`;
}

function main() {
  if (!existsSync(cli)) {
    console.error("cli/dist/index.js is missing. Build the CLI first: npm run build:cli");
    process.exit(1);
  }
  const output = formatWebOptions(JSON.parse(execFileSync(process.execPath, [cli, "options", "--json"], { encoding: "utf8" })));
  if (process.argv.includes("--check")) {
    const existing = existsSync(target) ? readFileSync(target, "utf8") : "";
    if (existing !== output) {
      console.error(
        `${relativeTarget} differs from the projection of \`praxiflow options --json\`. Run: npm run build:cli && npm run web:options`,
      );
      process.exit(1);
    }
    console.log(`${relativeTarget} matches the CLI.`);
  } else {
    writeFileSync(target, output);
    console.log(`Wrote ${relativeTarget}.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
