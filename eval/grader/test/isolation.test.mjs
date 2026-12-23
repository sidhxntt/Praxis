// The grader must contain no Praxis code (spec 12.3, 15 phase 7): it imports
// nothing from cli/, depends on no Praxis package and never runs praxiflow.
// The repository root's node_modules links `praxiflow` to cli/, so a bare
// import could reach it through Node's parent-folder lookup; this test resolves
// every specifier to make sure none does.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { builtinModules, createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const graderRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(graderRoot, "..", "..");
const cliRoot = join(repositoryRoot, "cli");
const manifest = JSON.parse(readFileSync(join(graderRoot, "package.json"), "utf8"));
const declared = new Set(Object.keys({ ...manifest.dependencies, ...manifest.devDependencies, ...manifest.optionalDependencies }));

function codeFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...codeFiles(path));
    else if (/\.(?:[cm]?js|[cm]?ts)$/.test(entry.name)) files.push(path);
  }
  return files;
}

const SPECIFIER_PATTERNS = [
  /\bimport\s+(?:[^"'`;]*?\sfrom\s+)?["'`]([^"'`]+)["'`]/g,
  /\bexport\s+[^"'`;]*?\sfrom\s+["'`]([^"'`]+)["'`]/g,
  /\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g,
  /\brequire\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g,
  /\bnew\s+URL\s*\(\s*["'`]([^"'`]+)["'`]\s*,\s*import\.meta\.url\s*\)/g,
];

export function specifiersOf(text) {
  const found = new Set();
  for (const pattern of SPECIFIER_PATTERNS) for (const match of text.matchAll(pattern)) found.add(match[1]);
  return [...found];
}

// The grader is bin/ and src/. Tests are checked for relative imports only:
// their fixtures spell out imports (bcryptjs, argon2) as strings, and this
// file's scanner self-test spells out forbidden ones.
const files = [...codeFiles(join(graderRoot, "bin")), ...codeFiles(join(graderRoot, "src"))];
const testFiles = codeFiles(join(graderRoot, "test")).filter((file) => file !== fileURLToPath(import.meta.url));
const inside = (path, root) => path === root || path.startsWith(`${root}${sep}`);
const packageName = (specifier) => (specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0]);

test("the grader has source files to check", () => {
  assert.ok(files.length >= 10, `expected the grader's modules, found ${files.length}`);
});

test("the specifier scanner sees every import form", () => {
  const sample = [
    'import a from "../../cli/src/index.js";',
    "import { b } from 'praxiflow';",
    'import "side-effect";',
    'export { c } from "./c.mjs";',
    'const d = await import("dynamic");',
    'const e = require("required");',
    'new URL("../package.json", import.meta.url);',
  ].join("\n");
  assert.deepEqual(new Set(specifiersOf(sample)), new Set(["../../cli/src/index.js", "praxiflow", "side-effect", "./c.mjs", "dynamic", "required", "../package.json"]));
});

test("no module imports anything from cli/ or outside the grader", () => {
  const problems = [];
  for (const file of [...files, ...testFiles]) {
    for (const specifier of specifiersOf(readFileSync(file, "utf8"))) {
      if (specifier.startsWith(".") || specifier.startsWith("/") || specifier.startsWith("file:")) {
        const target = specifier.startsWith("file:") ? fileURLToPath(specifier) : resolve(dirname(file), specifier);
        if (inside(target, cliRoot)) problems.push(`${relative(graderRoot, file)} imports ${specifier} (inside cli/)`);
        else if (!inside(target, graderRoot)) problems.push(`${relative(graderRoot, file)} imports ${specifier} (outside eval/grader)`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test("bare imports are Node built-ins or declared dependencies, never Praxis", () => {
  const builtins = new Set(builtinModules);
  const problems = [];
  for (const file of files) {
    for (const specifier of specifiersOf(readFileSync(file, "utf8"))) {
      if (/^[./]|^file:/.test(specifier)) continue;
      if (specifier.startsWith("node:") || builtins.has(specifier)) continue;
      const name = packageName(specifier);
      if (/praxi/i.test(name)) problems.push(`${relative(graderRoot, file)} imports ${specifier} (a Praxis package)`);
      else if (!declared.has(name)) problems.push(`${relative(graderRoot, file)} imports ${specifier}, which eval/grader/package.json does not declare`);
    }
  }
  assert.deepEqual(problems, []);
});

test("declared dependencies are exact registry versions and none is Praxis", () => {
  for (const [name, range] of Object.entries({ ...manifest.dependencies, ...manifest.devDependencies })) {
    assert.doesNotMatch(name, /praxi/i, `${name} is a Praxis package`);
    assert.match(range, /^\d+\.\d+\.\d+$/, `${name}@${range} must be an exact version`);
  }
});

test("bare imports resolve inside eval/grader/node_modules, not the repository root", { skip: !existsSync(join(graderRoot, "node_modules")) && "run npm ci in eval/grader first" }, () => {
  const problems = [];
  for (const file of files) {
    const require = createRequire(pathToFileURL(file));
    for (const specifier of specifiersOf(readFileSync(file, "utf8"))) {
      if (/^[./]|^file:|^node:/.test(specifier) || builtinModules.includes(specifier)) continue;
      let resolved;
      try {
        resolved = require.resolve(specifier);
      } catch {
        resolved = fileURLToPath(import.meta.resolve(specifier, pathToFileURL(file)));
      }
      const real = statSync(resolved) && resolved;
      if (!inside(real, join(graderRoot, "node_modules"))) problems.push(`${specifier} from ${relative(graderRoot, file)} resolves to ${relative(repositoryRoot, real)}`);
    }
  }
  assert.deepEqual(problems, []);
});

test("the grader never runs praxiflow, doctor or verify", () => {
  const problems = [];
  for (const file of files) {
    readFileSync(file, "utf8").split("\n").forEach((line, index) => {
      // The only allowed mention is the CI rule that refuses to run a step calling praxiflow.
      if (/praxiflow/i.test(line) && !/\/\\bpraxiflow\\b\//.test(line)) problems.push(`${relative(graderRoot, file)}:${index + 1}: ${line.trim()}`);
      if (/["'`](?:doctor|verify)["'`]/.test(line)) problems.push(`${relative(graderRoot, file)}:${index + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(problems, []);
});
