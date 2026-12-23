#!/usr/bin/env node
// Composes the full Flow matrix and a broad Pro matrix with the built CLI
// (run `npm run build` first) and checks invariants on every output:
//
//   node scripts/compose-matrix.mjs [--out <dir>] [--pro-random <n>] [--keep]
//
// Flow: every project type, language, framework, database, auth, cache and
// deployment subset with the starter UI (7,072 configurations; invalid ones
// must be rejected by validation, never by the composer).
// Pro: every capability alone, every pair, every capability with Terraform on
// each cloud, all capabilities, and a seeded random sample, on both stacks.
import { createRequire } from "node:module";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const dist = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../dist");
const { generateProject } = require(path.join(dist, "generator/generate.js"));
const { validateConfig } = require(path.join(dist, "config/schema.js"));
const { renderCheckovConfig } = require(path.join(dist, "generator/checkov.js"));
const { resolveModules } = require(path.join(dist, "config/resolver.js"));
const { proCapabilities, resolveProCapabilities } = require(path.join(dist, "config/pro.js"));

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index === -1 ? fallback : args[index + 1];
};
const keep = args.includes("--keep");
const proRandom = Number(option("--pro-random", "300"));
const outRoot = option("--out", undefined)
  ?? await mkdtemp(path.join(os.tmpdir(), "praxis-compose-matrix-"));

const stats = { flowAttempted: 0, flowComposed: 0, flowRejected: 0, proComposed: 0, failures: [] };
const rejections = new Map();

function subsets(items) {
  return items.reduce((all, item) => all.concat(all.map((set) => [...set, item])), [[]]);
}

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  }));
  return nested.flat();
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

async function checkOutput(label, config, output) {
  const problems = [];
  const files = await walk(output);
  const ignoreDirs = config.projectType === "fullstack" ? ["", "frontend", "backend"] : [""];
  for (const directory of ignoreDirs) {
    const file = path.join(output, directory, ".gitignore");
    if (!(await exists(file))) {
      problems.push(`missing ${path.join(directory, ".gitignore")}`);
      continue;
    }
    const rules = (await readFile(file, "utf8")).split("\n");
    if (!rules.includes(".env")) problems.push(`${file} does not ignore .env`);
    if (config.projectType !== "pro-backend" && !rules.includes("node_modules/")) {
      problems.push(`${file} does not ignore node_modules/`);
    }
  }
  if (!(await exists(path.join(output, ".gitattributes")))) problems.push("missing .gitattributes");
  if (files.some((file) => path.basename(file) === "gitignore")) problems.push("un-renamed gitignore");
  if (config.projectType === "frontend" && files.some((file) => file.endsWith("Dockerfile.backend"))) {
    problems.push("frontend-only project received Dockerfile.backend");
  }
  if (config.projectType === "pro-backend" && config.pro.stack === "python-django") {
    const mode = (await stat(path.join(output, "manage.py"))).mode & 0o777;
    if (mode !== 0o755) problems.push(`manage.py mode ${mode.toString(8)}`);
  }
  if (config.projectType === "pro-backend") {
    // The image installs only from the lockfile, whatever the capabilities patch into the Dockerfile.
    const dockerfile = (await readFile(path.join(output, "Dockerfile"), "utf8")).replace(/"[^"\n]*"/g, '""');
    if (config.pro.stack === "python-django") {
      if (!dockerfile.includes("COPY pyproject.toml pdm.lock* ./")) problems.push("Dockerfile does not copy pdm.lock");
      const installs = dockerfile.match(/\bpdm (install|sync|lock)\b[^\n]*/g) ?? [];
      if (installs.join() !== "pdm install --check --frozen-lockfile --prod --no-editable") problems.push(`Dockerfile installs with ${installs.join(", ") || "nothing"}`);
    } else {
      const readonly = dockerfile.indexOf("ENV GOFLAGS=-mod=readonly");
      if (readonly < 0 || /go mod tidy/.test(dockerfile)) problems.push("Dockerfile does not build read-only from go.sum");
      if ([...dockerfile.matchAll(/go build /g)].some((match) => (match.index ?? 0) < readonly)) problems.push("Dockerfile builds before GOFLAGS=-mod=readonly");
    }
    let checkov;
    try {
      checkov = await readFile(path.join(output, ".checkov.yaml"), "utf8");
    } catch {
      checkov = undefined;
    }
    if (checkov !== renderCheckovConfig(config)) problems.push(".checkov.yaml is missing or not the one for this capability set");
  }
  for (const file of files) {
    if (path.basename(file) === "package.json") {
      try {
        JSON.parse(await readFile(file, "utf8"));
      } catch {
        problems.push(`invalid JSON in ${path.relative(output, file)}`);
      }
    }
    if (/\.(ts|tsx|js|jsx|mjs|json|ya?ml|md|py|go|toml|tf|env|example)$/.test(file)) {
      const text = await readFile(file, "utf8");
      const token = text.match(/\{\{(projectName|packageManager|proStack|cloud|backendPort|requestedCapabilities|impliedCapabilities|resolvedCapabilities)\}\}/);
      if (token) problems.push(`unresolved ${token[0]} in ${path.relative(output, file)}`);
    }
  }
  if (problems.length > 0) stats.failures.push({ label, problems });
}

async function attempt(label, input, kind) {
  let config;
  try {
    config = validateConfig(input);
    resolveModules(config);
  } catch (error) {
    if (kind === "flow") {
      stats.flowRejected += 1;
      const reason = error.message;
      rejections.set(reason, (rejections.get(reason) ?? 0) + 1);
      return;
    }
    stats.failures.push({ label, problems: [`rejected: ${error.message}`] });
    return;
  }
  const cwd = await mkdtemp(path.join(outRoot, "run-"));
  try {
    const output = await generateProject(config, { cwd });
    if (kind === "flow") stats.flowComposed += 1;
    else stats.proComposed += 1;
    await checkOutput(label, config, output);
  } catch (error) {
    stats.failures.push({ label, problems: [`compose failed: ${error.message}`] });
  } finally {
    if (!keep) await rm(cwd, { recursive: true, force: true });
  }
}

const frameworks = ["next", "vite", "vue", "astro", "angular"];
const databases = ["postgres", "mongo", "none"];
const auths = ["self-hosted", "clerk", "supabase", "none"];
const caches = ["redis", "memcached", "none"];
const deployments = subsets(["vercel", "netlify", "railway", "render", "docker"]);

const flow = [];
for (const language of ["typescript", "javascript"]) {
  for (const deployment of deployments) {
    for (const framework of frameworks) {
      flow.push({ projectType: "frontend", language, frontend: { framework, styling: "tailwind-shadcn" }, deployment });
    }
    for (const database of databases) {
      for (const auth of auths) {
        for (const cache of caches) {
          const backend = { framework: "express", database, auth, cache };
          flow.push({ projectType: "backend", language, backend, deployment });
          for (const framework of frameworks) {
            flow.push({ projectType: "fullstack", language, frontend: { framework, styling: "tailwind-shadcn" }, backend, deployment });
          }
        }
      }
    }
  }
}

let index = 0;
for (const entry of flow) {
  stats.flowAttempted += 1;
  const input = {
    schemaVersion: 1,
    name: `flow-${index++}`,
    packageManager: ["npm", "pnpm", "yarn", "bun"][index % 4],
    installDependencies: false,
    initializeGit: false,
    ...entry,
  };
  await attempt(JSON.stringify(entry), input, "flow");
  if (index % 1000 === 0) console.log(`flow ${index}/${flow.length}`);
}

// Every UI template on every target it ships for (its manifest says which),
// standalone and in a fullstack workspace with Docker (the UI modules replace
// starter files and add assets).
const { UI_STYLES } = require(path.join(dist, "ui/catalog.js"));
let uiComposed = 0;
for (const { id: style, frameworks: heroFrameworks } of UI_STYLES) {
  for (const framework of heroFrameworks) {
    for (const language of framework === "angular" ? ["typescript"] : ["typescript", "javascript"]) {
      for (const projectType of ["frontend", "fullstack"]) {
        const entry = {
          projectType,
          language,
          frontend: { framework, styling: "tailwind-shadcn", ui: { mode: "template", style } },
          ...(projectType === "fullstack"
            ? { backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "redis" } }
            : {}),
          deployment: ["docker"],
        };
        const before = stats.flowComposed;
        await attempt(JSON.stringify(entry), {
          schemaVersion: 1,
          name: `ui-${index++}`,
          packageManager: "npm",
          installDependencies: false,
          initializeGit: false,
          ...entry,
        }, "flow");
        if (stats.flowComposed > before) {
          stats.flowComposed -= 1;
          uiComposed += 1;
        }
      }
    }
  }
}
console.log(`ui templates composed: ${uiComposed}`);

let seed = 20261220;
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const proSets = [];
for (const capability of proCapabilities) proSets.push([capability]);
for (let a = 0; a < proCapabilities.length; a += 1) {
  for (let b = a + 1; b < proCapabilities.length; b += 1) {
    proSets.push([proCapabilities[a], proCapabilities[b]]);
  }
}
for (const capability of proCapabilities) {
  for (const cloud of ["aws", "azure", "gcp"]) proSets.push({ capabilities: [capability, "terraform"], cloud });
}
proSets.push([...proCapabilities]);
for (let n = 0; n < proRandom; n += 1) {
  proSets.push(proCapabilities.filter(() => random() < 0.35));
}

for (const stack of ["python-django", "go-gin"]) {
  for (const set of proSets) {
    const requested = [...new Set(Array.isArray(set) ? set : set.capabilities)];
    // Terraform can be implied (edge protection, database resilience, disaster
    // recovery), and the CLI then asks for a cloud, so check the resolved set.
    const resolved = resolveProCapabilities(requested);
    const cloud = Array.isArray(set)
      ? resolved.includes("terraform") ? ["aws", "azure", "gcp"][Math.floor(random() * 3)] : undefined
      : set.cloud;
    const input = {
      schemaVersion: 2,
      name: `pro-${index++}`,
      projectType: "pro-backend",
      pro: { stack, requestedCapabilities: requested, resolvedCapabilities: resolved, cloud },
      installDependencies: false,
      initializeGit: false,
    };
    await attempt(`${stack} ${requested.join(",")} ${cloud ?? ""}`, input, "pro");
  }
  console.log(`pro ${stack} done`);
}

console.log(JSON.stringify({
  flowAttempted: stats.flowAttempted,
  flowComposed: stats.flowComposed,
  flowRejectedByValidation: stats.flowRejected,
  flowRejections: Object.fromEntries(rejections),
  uiTemplatesComposed: uiComposed,
  proComposed: stats.proComposed,
  failures: stats.failures.length,
}, null, 2));
for (const failure of stats.failures.slice(0, 40)) {
  console.log(`FAIL ${failure.label}\n  ${failure.problems.join("\n  ")}`);
}
if (!keep && !option("--out", undefined)) await rm(outRoot, { recursive: true, force: true });
process.exit(stats.failures.length === 0 ? 0 : 1);
