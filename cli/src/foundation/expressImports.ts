/**
 * The import rules of an Express project, checked without dependency-cruiser:
 * the rules it would run (dependencyCruiserConfig) over the imports read from
 * the sources, so doctor --architecture never says that all is well while
 * lint:architecture fails.
 */
import { DependencyCruiserRule, dependencyCruiserConfig, renderDependencyCruiserConfig } from "./enforcement";
import { matchesAnyGlob } from "./glob";
import { backendRelative, projectPath } from "./model";
import { passedDatabaseSeverity } from "./passedDatabase";
import { lineAt, maskSource } from "./source";
import { ArchitectureRecord, backendKind, Finding } from "./types";

export const IMPORT_RULES = {
  layer: "layer-import",
  data: "data-access",
  internals: "module-internals",
  order: "call-order",
} as const;

/** Every module a TypeScript file imports: type-only imports, re-exports, import() and require() included. */
export function typescriptImports(source: string): Array<{ specifier: string; line: number }> {
  const { code, text } = maskSource(source, "typescript");
  const imports: Array<{ specifier: string; line: number }> = [];
  for (const match of text.matchAll(/(?<![\w$.])(?:from|(?:import|require)\s*\(|import)\s*(["'`])([^"'`\n$]+)\1/g)) {
    // Inside a string: the masked code has nothing there.
    if (code[match.index] === " ") continue;
    imports.push({ specifier: match[2], line: lineAt(text, match.index + match[0].length) });
  }
  return imports;
}

function join(folder: string, path: string): string {
  const parts: string[] = [];
  for (const part of `${folder}/${path}`.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

/** compilerOptions.paths of the backend's tsconfig.json, for a project that imports by alias ("@/*": ["src/*"]). */
function pathAliases(tsconfig: string | undefined): Array<{ prefix: string; suffix?: string; targets: string[] }> {
  try {
    const { baseUrl = ".", paths = {} } = JSON.parse(maskSource(tsconfig ?? "{}", "typescript").text.replace(/,(\s*[}\]])/g, "$1")).compilerOptions ?? {};
    return Object.entries(paths as Record<string, string[]>).map(([pattern, targets]) => {
      const [prefix, suffix] = pattern.split("*");
      return { prefix, suffix, targets: targets.map((target) => join(baseUrl, target)) };
    });
  } catch {
    return [];
  }
}

/** Resolves a specifier to a file relative to the backend, or a package to its folder in node_modules. */
function resolver(files: ReadonlyMap<string, string>, tsconfig: string | undefined): (from: string, specifier: string) => string {
  const aliases = pathAliases(tsconfig);
  const existing = (path: string): string | undefined => {
    const js = /^(.*)\.([cm]?)js$/.exec(path);
    const candidates = js
      ? [`${js[1]}.${js[2]}ts`, `${js[1]}.tsx`, path]
      : [path, `${path}.ts`, `${path}.tsx`, `${path}.js`, `${path}/index.ts`, `${path}/index.js`];
    return candidates.find((candidate) => files.has(candidate));
  };
  return (from, specifier) => {
    if (specifier.startsWith(".")) {
      const path = join(from.slice(0, from.lastIndexOf("/") + 1), specifier);
      // Generated code may not be there yet: its path still says what it is.
      return existing(path) ?? path;
    }
    for (const { prefix, suffix, targets } of aliases) {
      const matches = suffix === undefined
        ? specifier === prefix
        : specifier.length >= prefix.length + suffix.length && specifier.startsWith(prefix) && specifier.endsWith(suffix);
      if (!matches) continue;
      const middle = suffix === undefined ? "" : specifier.slice(prefix.length, specifier.length - suffix.length);
      const path = targets.map((target) => existing(target.replace("*", middle))).find((file) => file !== undefined);
      if (path) return path;
    }
    return `node_modules/${specifier}/`;
  };
}

/** Whether an import breaks a rule, as dependency-cruiser decides it: $1 in `to` is the first group `from` matched. */
function breaks(rule: DependencyCruiserRule, from: string, to: string): boolean {
  const matched = rule.from.path ? new RegExp(rule.from.path).exec(from) : [];
  if (!matched || (rule.from.pathNot && new RegExp(rule.from.pathNot).test(from))) return false;
  const pattern = (source: string) => new RegExp(source.replace(/\$(\d)/g, (_, group: string) => (matched[Number(group)] ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  return (!rule.to.path || pattern(rule.to.path).test(to)) && !(rule.to.pathNot && pattern(rule.to.pathNot).test(to));
}

function ruleId(name: string): string {
  if (name === "praxis-data-access") return IMPORT_RULES.data;
  if (name.endsWith("-module-public-entry")) return IMPORT_RULES.internals;
  return name.startsWith("praxis-flow-") ? IMPORT_RULES.order : IMPORT_RULES.layer;
}

/** A config without what a formatter or another Praxis version changes in it. */
const comparable = (config: string) => config.replace(/^\/[/*].*$/gm, "").replace(/praxiflow@[\w.-]+/g, "").replace(/["'\s,]/g, "");

export function checkExpressImports(record: ArchitectureRecord, files: ReadonlyMap<string, string>): Finding[] {
  if (backendKind(record) !== "express") return [];
  const rules = dependencyCruiserConfig(record).forbidden.filter((rule) => !rule.to.circular);
  const backend = new Map<string, string>();
  for (const path of [...files.keys()].sort()) {
    const relative = backendRelative(record, path);
    if (relative) backend.set(relative, files.get(path) as string);
  }
  // lint:architecture reads the project's config. One the project edited may allow this, so it is only a warning here.
  const config = backend.get(record.enforcement.config);
  const edited = config !== undefined && comparable(config) !== comparable(renderDependencyCruiserConfig(record));
  const resolve = resolver(backend, backend.get("tsconfig.json"));
  const findings: Finding[] = [];
  for (const [relative, source] of backend) {
    if (!/\.[cm]?[jt]sx?$/.test(relative) || !matchesAnyGlob(relative, ["src/**", "test/**", ...record.sources.include]) || matchesAnyGlob(relative, record.sources.exclude)) continue;
    // lint:architecture reads src and test. The rest of the layers (prisma/seed.ts) is checked only here.
    const onlyHere = !/^(?:src|test)\//.test(relative) && passedDatabaseSeverity(record) === "warning";
    const path = projectPath(record, relative);
    for (const item of typescriptImports(source)) {
      const target = resolve(relative, item.specifier);
      for (const rule of rules) {
        if (!breaks(rule, relative, target)) continue;
        const [message, fix] = rule.comment.split(/\s*\bFix:\s*/);
        findings.push({
          file: path,
          line: item.line,
          rule: ruleId(rule.name),
          severity: edited || onlyHere ? "warning" : "error",
          message: `${path} imports ${target.startsWith("node_modules/") ? item.specifier : projectPath(record, target)}: ${message}`,
          fix: `${fix.charAt(0).toUpperCase()}${fix.slice(1)}${edited ? ` ${projectPath(record, record.enforcement.config)} was edited: ${record.enforcement.command} says whether it allows this.` : ""}`,
        });
      }
    }
  }
  return findings;
}
