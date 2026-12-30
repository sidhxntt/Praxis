import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  formatResolvedContext,
  loadContextMap,
  resolveContext,
  validateContextMap,
} from "../../scripts/template-context-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("context map covers every architecture family and infrastructure target", async () => {
  const map = await loadContextMap(root);
  assert.equal(map.schemaVersion, 1);
  for (const id of [
    "standard-frontend",
    "standard-express",
    "standard-fullstack",
    "server-django",
    "server-gin",
    "pro-django",
    "pro-gin",
    "infra-compose",
    "infra-kubernetes",
    "infra-terraform-shared",
    "infra-terraform-aws",
    "infra-terraform-azure",
    "infra-terraform-gcp",
  ]) assert.ok(map.bundles[id], `missing ${id}`);
});

test("standard configuration resolves ordered frontend, backend, and integration context", async () => {
  const map = await loadContextMap(root);
  const result = resolveContext(map, {
    schemaVersion: 1,
    projectName: "acme",
    projectType: "fullstack",
    packageManager: "npm",
    frontend: { framework: "next", language: "typescript", styling: "tailwind-shadcn", ui: { mode: "template", style: "omni" } },
    backend: { framework: "express", language: "typescript", database: "postgres", auth: "self-hosted", cache: "redis" },
    deployment: ["docker"],
  });
  assert.deepEqual(result.bundleIds.slice(0, 3), [
    "template-foundations",
    "standard-frontend",
    "standard-express",
  ]);
  for (const id of ["standard-fullstack", "standard-database", "standard-auth", "standard-cache", "standard-docker"])
    assert.ok(result.bundleIds.includes(id), `missing resolved ${id}`);
  for (const source of [
    "cli/templates/frontend.next",
    "cli/templates/ui.omni",
    "cli/templates/server.express",
    "cli/templates/auth.self-hosted",
    "cli/templates/cache.redis",
    "cli/templates/deployment.docker",
  ]) assert.ok(result.sources.includes(source), `missing selected source ${source}`);
});

test("1.x production-backend configuration resolves the 2.0 stack, capability prerequisites and the Terraform cloud", async () => {
  const map = await loadContextMap(root);
  const result = resolveContext(map, {
    schemaVersion: 2,
    projectName: "acme-pro",
    projectType: "pro-backend",
    packageManager: "npm",
    deployment: [],
    pro: {
      stack: "python-django",
      requestedCapabilities: ["scheduled-jobs", "terraform"],
      resolvedCapabilities: [
        "redis-cache", "background-jobs", "scheduled-jobs", "kubernetes", "terraform",
        "autoscaling", "high-availability", "edge-protection", "database-resilience", "cloud-secrets",
      ],
      cloud: "aws",
    },
  });
  const redis = result.bundleIds.indexOf("capability-redis-cache");
  const jobs = result.bundleIds.indexOf("capability-background-jobs");
  const scheduled = result.bundleIds.indexOf("capability-scheduled-jobs");
  assert.ok(redis >= 0 && redis < jobs && jobs < scheduled);
  assert.ok(result.bundleIds.includes("infra-terraform-shared"));
  assert.ok(result.bundleIds.includes("infra-terraform-aws"));
  assert.ok(result.bundleIds.includes("server-django"));
  assert.ok(result.sources.includes("cli/templates/server.django"));
  assert.ok(!result.sources.some((source) => /pro\.(core|django|gin)$/.test(source)), "1.x stack folders are gone");
});

test("schema version 4 configurations resolve every backend's context", async () => {
  const map = await loadContextMap(root);
  const server = resolveContext(map, {
    schemaVersion: 4,
    name: "shop",
    shape: "fullstack",
    backend: {
      architecture: "server",
      stack: "gin",
      database: "postgres",
      auth: { provider: "jwt", social: false, fineGrained: false },
      capabilities: { requested: ["background-jobs"], resolved: ["jwt-auth", "redis-cache", "background-jobs"] },
      infrastructure: { kubernetes: false, terraform: null },
      deployment: [],
    },
    frontend: { framework: "next", language: "typescript", styling: "tailwind-shadcn", ui: { mode: "starter" }, deployment: ["vercel"] },
    packageManager: "npm",
  });
  for (const id of ["standard-frontend", "server-gin", "infra-compose", "capability-background-jobs", "agent-foundation", "standard-deployment"]) {
    assert.ok(server.bundleIds.includes(id), `missing ${id}`);
  }
  for (const source of ["cli/templates/server.gin", "cli/templates/pro.capability.background-jobs", "cli/templates/foundation.core", "cli/templates/deployment.vercel"]) {
    assert.ok(server.sources.includes(source), `missing ${source}`);
  }
  assert.ok(server.pages.some((page) => page.localPath === "docs/layout-contract.md"));

  const serverless = resolveContext(map, {
    schemaVersion: 4,
    name: "notes",
    shape: "backend",
    backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" }, capabilities: { requested: [], resolved: [] }, environments: ["dev", "prod"] },
  });
  assert.ok(serverless.bundleIds.includes("serverless-supabase"));
  assert.ok(serverless.sources.includes("cli/templates/serverless.supabase"));
  assert.throws(() => resolveContext(map, { schemaVersion: 4, shape: "backend", backend: { architecture: "server", stack: "rails" } }), /unsupported server stack/i);
});

test("text and JSON formats expose identical ordered bundle membership", async () => {
  const map = await loadContextMap(root);
  const result = resolveContext(map, { bundles: ["pro-gin", "infra-kubernetes"] });
  const json = JSON.parse(formatResolvedContext(result, "json"));
  const text = formatResolvedContext(result, "text");
  assert.deepEqual(json.bundleIds, result.bundleIds);
  for (const id of result.bundleIds) assert.match(text, new RegExp(`(?:^|\\n)- ${id}(?:\\n|$)`));
});

test("unknown bundle selections fail instead of returning partial context", async () => {
  const map = await loadContextMap(root);
  assert.throws(() => resolveContext(map, { bundles: ["not-real"] }), /unknown context bundle/i);
});

test("unknown configuration selections fail instead of inventing source paths", async () => {
  const map = await loadContextMap(root);
  assert.throws(() => resolveContext(map, {
    schemaVersion: 1,
    projectType: "frontend",
    frontend: { framework: "not-a-framework", ui: { mode: "none" } },
    deployment: [],
  }), /unsupported frontend framework/i);
  assert.throws(() => resolveContext(map, {
    schemaVersion: 1,
    projectType: "frontend",
    frontend: { framework: "next", ui: { mode: "template", style: "not-a-style" } },
    deployment: [],
  }), /unsupported UI style/i);
});

test("resolved Wiki URLs preserve canonical acronym casing", async () => {
  const map = await loadContextMap(root);
  const result = resolveContext(map, { bundles: ["standard-ui"] });
  const uiPage = result.pages.find(({ localPath }) => localPath === "docs/ui-templates.md");
  assert.equal(uiPage.wikiUrl, "https://github.com/sidhxntt/Praxis/wiki/UI-Templates");
});

test("context validation reports missing capability coverage", async () => {
  const map = structuredClone(await loadContextMap(root));
  delete map.capabilityBundles["jwt-auth"];
  const failures = await validateContextMap(map, root);
  assert.ok(failures.some((failure) => failure.includes("jwt-auth")));
});

test("context validation fails when the capability list cannot be read", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "praxis-context-unreadable-"));
  await mkdir(path.join(directory, "cli/src/config"), { recursive: true });
  await mkdir(path.join(directory, "cli/templates"), { recursive: true });
  await writeFile(path.join(directory, "cli/src/config/capabilities.ts"), "export const CAPABILITIES = readCatalog();\n");
  const failures = await validateContextMap(await loadContextMap(root), directory);
  assert.ok(failures.some((failure) => failure.startsWith("cannot read the capability list")), failures.join("\n"));
});

test("CLI refuses wrong options with one line and exit code 2", () => {
  for (const [args, message] of [
    [["--config"], /--config needs a value/],
    [["--config", "--json"], /--config needs a value/],
    [["--bundle"], /--bundle needs a value/],
    [["--bundle", "server-gin", "--bundle", "--json"], /--bundle needs a value/],
    [["--bundle", ""], /--bundle needs a value/],
    [["--bogus"], /Unknown option: --bogus/],
    [["--config", "a.json", "--config", "b.json"], /--config can be given once/],
    [["--config", "a.json", "--bundle", "server-gin"], /either --config or --bundle, not both/],
    [[], /^Usage: /],
  ]) {
    const result = spawnSync(process.execPath, ["scripts/resolve-template-context.mjs", ...args], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 2, `${args.join(" ")}: ${result.stderr}`);
    assert.equal(result.stdout, "", args.join(" "));
    assert.match(result.stderr, message, args.join(" "));
    assert.equal(result.stderr.trimEnd().split("\n").length, 1, result.stderr);
  }
});

test("CLI refuses an unknown bundle and an unreadable config with one line", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "praxis-context-refused-"));
  const config = async (name, content) => {
    await writeFile(path.join(directory, name), content);
    return ["--config", path.join(directory, name)];
  };
  const gin = (capability) => JSON.stringify({
    schemaVersion: 4, shape: "backend",
    backend: { architecture: "server", stack: "gin", capabilities: { requested: [capability] } },
  });
  for (const [args, message] of [
    [["--bundle", "nope"], /Unknown context bundle: nope/],
    [["--bundle", "constructor"], /Unknown context bundle: constructor/],
    [["--bundle", "__proto__"], /Unknown context bundle: __proto__/],
    [await config("capability.json", gin("constructor")), /Unsupported capability: constructor/],
    [await config("null.json", "null"), /the configuration must be a JSON object/],
    [await config("broken.json", '{\n  "shape": backend\n}\n'), /is not valid JSON/],
    [["--config", path.join(directory, "missing.json")], /no such file/],
  ]) {
    const result = spawnSync(process.execPath, ["scripts/resolve-template-context.mjs", ...args], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 1, `${args.join(" ")}: ${result.stdout}`);
    assert.equal(result.stdout, "", args.join(" "));
    assert.match(result.stderr, message, args.join(" "));
    assert.equal(result.stderr.trimEnd().split("\n").length, 1, result.stderr);
  }
});

test("CLI resolves a config in both output modes", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "praxis-context-"));
  const configPath = path.join(directory, "praxis.config.json");
  await writeFile(configPath, JSON.stringify({
    schemaVersion: 1,
    projectName: "api",
    projectType: "backend",
    packageManager: "npm",
    backend: { framework: "express", language: "typescript", database: "none", auth: "none", cache: "none" },
    deployment: [],
  }));
  const textResult = spawnSync(process.execPath, ["scripts/resolve-template-context.mjs", "--config", configPath], { cwd: root, encoding: "utf8" });
  const jsonResult = spawnSync(process.execPath, ["scripts/resolve-template-context.mjs", "--config", configPath, "--json"], { cwd: root, encoding: "utf8" });
  assert.equal(textResult.status, 0, textResult.stderr);
  assert.equal(jsonResult.status, 0, jsonResult.stderr);
  const json = JSON.parse(jsonResult.stdout);
  for (const id of json.bundleIds) assert.match(textResult.stdout, new RegExp(`(?:^|\\n)- ${id}(?:\\n|$)`));
});

test("Home and sidebar establish the two-domain Wiki for one product", async () => {
  const home = await readFile(path.join(root, "docs/index.md"), "utf8");
  const sidebar = await readFile(path.join(root, "docs/_Sidebar.md"), "utf8");
  for (const content of [home, sidebar]) {
    assert.match(content, /Praxis Core Internals/);
    assert.match(content, /Praxis Template Architecture/);
    assert.match(content, /Template Agent Guide/);
  }
  assert.match(home, /flowchart/);
  assert.match(home, /not (?:a )?runtime dependency/i);
  assert.match(home, /the architecture foundation for agentic development/);
  assert.match(home, /server/);
  assert.match(home, /serverless/);
  for (const page of ["layout-contract.md", "agent-foundation.md", "migration-from-1x.md"]) assert.match(home, new RegExp(escapeRegExp(page)));
});

test("retired product names appear only on the 1.x migration page and the moved-page stubs", async () => {
  const { readdir } = await import("node:fs/promises");
  const allowed = new Set(["migration-from-1x.md", "edge-case-status.md", "release-notes-2.0.0.md"]);
  for (const name of await readdir(path.join(root, "docs"))) {
    if (!name.endsWith(".md") || allowed.has(name)) continue;
    const markdown = await readFile(path.join(root, "docs", name), "utf8");
    assert.doesNotMatch(markdown, /Praxis (?:Flow|Pro)\b|Standard Praxis/, `${name} names a retired product`);
  }
  for (const file of ["README.md", "SUMMARY.md"]) {
    const markdown = await readFile(path.join(root, file), "utf8");
    assert.doesNotMatch(markdown, /Praxis (?:Flow|Pro)\b|Standard Praxis/, `${file} names a retired product`);
  }
});

test("rendered Wiki links use display text before the page target", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "praxis-wiki-links-"));
  const result = spawnSync(process.execPath, ["scripts/render-github-wiki.mjs", directory], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  const sidebar = await readFile(path.join(directory, "_Sidebar.md"), "utf8");
  assert.match(sidebar, /\[\[What Praxis is\|Overview\]\]/);
  assert.match(sidebar, /\[\[Core overview\|Core-Internals\]\]/);
});

test("major backend pages satisfy the shared architecture contract", async () => {
  const headings = [
    "Generated directory map",
    "Runtime entry points",
    "Request lifecycle",
    "Dependency wiring",
    "Startup, readiness, and shutdown",
    "Capability integration",
    "Infrastructure relationship",
    "Extension points",
    "Authoritative sources and tests",
  ];
  for (const file of ["express-architecture.md", "django-architecture.md", "gin-architecture.md"]) {
    const markdown = await readFile(path.join(root, "docs", file), "utf8");
    for (const heading of headings) assert.match(markdown, new RegExp(`## ${heading}`), `${file} lacks ${heading}`);
  }
});

test("renderer registers every context page and both domain overviews", async () => {
  const renderer = await readFile(path.join(root, "scripts/render-github-wiki.mjs"), "utf8");
  const map = await loadContextMap(root);
  const expected = new Set([
    "docs/core-internals.md",
    "docs/template-architecture.md",
    "docs/template-agent-guide.md",
    ...Object.values(map.bundles).flatMap((bundle) => bundle.pages),
  ]);
  for (const page of expected) {
    assert.match(renderer, new RegExp(`"${escapeRegExp(path.basename(page))}"`), `renderer omits ${page}`);
  }
});

test("Wiki workflow watches context tooling and publishes every rendered page", async () => {
  const workflow = await readFile(path.join(root, ".github/workflows/wiki.yml"), "utf8");
  const renderer = await readFile(path.join(root, "scripts/render-github-wiki.mjs"), "utf8");
  for (const watched of ["scripts/check-template-context.mjs", "scripts/template-context-lib.mjs", "scripts/resolve-template-context.mjs", "tests/docs/**"]) {
    assert.match(workflow, new RegExp(escapeRegExp(watched)), `workflow does not watch ${watched}`);
  }
  const destinations = [...renderer.matchAll(/\["[^"]+\.md", "([^"]+\.md)"\]/g)].map((match) => match[1]);
  assert.ok(destinations.length > 0, "no Wiki destinations found in scripts/render-github-wiki.mjs");
  for (const destination of destinations) assert.match(workflow, new RegExp(`\\b${escapeRegExp(destination)}\\b`), `workflow does not publish ${destination}`);
});

test("Template Agent Guide defines the canonical bootstrap sequence", async () => {
  const guide = await readFile(path.join(root, "docs/template-agent-guide.md"), "utf8");
  assert.match(guide, /docs\/template-agent-guide\.md/);
  assert.match(guide, /resolve-template-context\.mjs/);
  for (const phrase of [
    "Read the Template Agent Guide",
    "Resolve the context bundle",
    "Read every required architecture page",
    "Inspect authoritative sources",
    "State the loaded context",
    "Run every required verification command",
  ]) assert.match(guide, new RegExp(phrase, "i"));
});

test("Agent Guide provides a reusable prompt for new coding-agent sessions", async () => {
  const guide = await readFile(path.join(root, "docs/agent-guide.md"), "utf8");

  assert.match(guide, /## Prompt for a new agent session/);
  assert.match(guide, /Read `docs\/template-agent-guide\.md` completely/);
  assert.match(guide, /resolve-template-context\.mjs --config/);
  assert.match(guide, /--bundle <id>/);
  assert.match(guide, /State the loaded bundle/);
  assert.match(guide, /run every returned verification command/i);
  assert.match(guide, /GitHub-only/i);
});
