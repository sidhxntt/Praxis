/**
 * Architecture checks for `doctor --architecture` (spec 10.4) and therefore
 * `verify` and CI: pure functions over a map of project files. Each finding
 * names the file, the line, the rule and the fix.
 */
import { matchesAnyGlob, normalizePath } from "./glob";
import { adoptedSupabase, isAdopted } from "./adopted";
import { backendRelative, featureForPath, importAccess, layerForPath, projectPath } from "./model";
import { ARCHITECTURE_RECORD_FILE } from "./record";
import { ArchitectureRecord, backendKind, Finding, ProjectFiles } from "./types";
import { checkDuplicateFunctions, DUPLICATE_RULE } from "./duplicates";
import { checkExpressImports, IMPORT_RULES } from "./expressImports";
import { checkPassedDatabase, PASSED_DATABASE_RULE, passedDatabaseSeverity } from "./passedDatabase";
import { maskSource } from "./source";

export const CHECK_RULES = {
  envOutsideConfig: "env-outside-config",
  modulePublicEntry: "module-public-entry",
  moduleTest: "module-test",
  featureNotInRecord: "feature-not-in-record",
  missingAnchor: "missing-anchor",
  outsideLayers: "outside-layers",
  legacyModule: "legacy-module",
  supabaseRls: "supabase-rls",
  supabaseVerifyJwt: "supabase-verify-jwt",
  supabaseServiceRole: "supabase-service-role-in-frontend",
  supabaseMigrationHeader: "supabase-migration-header",
  supabaseTypesStale: "supabase-types-stale",
  convexAuthMarker: "convex-auth-marker",
  layerImport: IMPORT_RULES.layer,
  dataAccess: IMPORT_RULES.data,
  moduleInternals: IMPORT_RULES.internals,
  callOrder: IMPORT_RULES.order,
  passedDatabase: PASSED_DATABASE_RULE,
  duplicateFunction: DUPLICATE_RULE,
  convexDbOutsideHandler: "convex-db-outside-handler",
  convexValidators: "convex-validators",
} as const;

type Files = ReadonlyMap<string, string>;

function toMap(files: ProjectFiles): Files {
  if (files instanceof Map) {
    const result = new Map<string, string>();
    for (const [path, contents] of files) result.set(normalizePath(path), contents);
    return result;
  }
  const record = files as Readonly<Record<string, string>>;
  return new Map(Object.keys(record).map((path) => [normalizePath(path), record[path]]));
}

function sortedPaths(files: Files): string[] {
  return [...files.keys()].sort();
}

function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

/** Backend files: [project path, backend-relative path, contents]. */
function backendFiles(record: ArchitectureRecord, files: Files): Array<[string, string, string]> {
  const result: Array<[string, string, string]> = [];
  for (const path of sortedPaths(files)) {
    const relative = backendRelative(record, path);
    if (relative !== undefined && relative !== "") result.push([path, relative, files.get(path) as string]);
  }
  return result;
}

function isSource(record: ArchitectureRecord, relative: string): boolean {
  return matchesAnyGlob(relative, record.sources.include) && !matchesAnyGlob(relative, record.sources.exclude);
}

function isTest(record: ArchitectureRecord, relative: string): boolean {
  return matchesAnyGlob(relative, record.tests);
}

function explainHint(record: ArchitectureRecord, path: string): string {
  return `npx praxiflow@${record.praxisVersion} explain ${path}`;
}

// ---------------------------------------------------------------------------
// Environment reads outside config
// ---------------------------------------------------------------------------

const ENV_READS: Readonly<Record<string, RegExp>> = {
  typescript: /\bprocess\.env\b|\bDeno\.env\b/,
  python: /\bos\.environ\b|\bos\.getenv\s*\(|^\s*from\s+os\s+import\s+[^\n]*\b(?:environ|getenv)\b/,
  go: /\bos\.(?:Getenv|LookupEnv|Environ|ExpandEnv)\s*\(/,
};

const COMMENT_LINE: Readonly<Record<string, RegExp>> = {
  typescript: /^\s*(?:\/\/|\/\*|\*)/,
  python: /^\s*#/,
  go: /^\s*(?:\/\/|\/\*|\*)/,
};

export function checkEnvOutsideConfig(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  const findings: Finding[] = [];
  const pattern = ENV_READS[record.language];
  const comment = COMMENT_LINE[record.language];
  for (const [path, relative, contents] of backendFiles(record, toMap(files))) {
    if (!isSource(record, relative) || isTest(record, relative) || matchesAnyGlob(relative, record.envAccess)) continue;
    contents.split("\n").forEach((text, index) => {
      if (comment.test(text) || !pattern.test(text)) return;
      findings.push({
        file: path,
        line: index + 1,
        rule: CHECK_RULES.envOutsideConfig,
        severity: "error",
        message: `${path} reads the environment; only ${record.envAccess.join(", ")} may.`,
        fix: "Add the value to the typed config, read it there, and pass it in (as a function argument or through the composition root).",
      });
    });
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Feature modules: public entry, test, recorded
// ---------------------------------------------------------------------------

export function checkModules(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  const map = toMap(files);
  const rules = record.moduleRules;
  const features = new Map<string, { folder: string; files: string[] }>();
  for (const [, relative] of backendFiles(record, map)) {
    const feature = featureForPath(record, relative);
    if (!feature || !feature.file) continue;
    const entry = features.get(feature.name) ?? { folder: feature.folder, files: [] };
    entry.files.push(feature.file);
    features.set(feature.name, entry);
  }
  const findings: Finding[] = [];
  for (const name of [...features.keys()].sort()) {
    const { folder, files: inside } = features.get(name) as { folder: string; files: string[] };
    const hasSource = inside.some((file) => isSource(record, `${folder}/${file}`));
    if (!hasSource) continue;
    const folderPath = projectPath(record, folder);
    if (rules.publicEntry && !inside.includes(rules.publicEntry)) {
      findings.push({
        file: folderPath,
        line: null,
        rule: CHECK_RULES.modulePublicEntry,
        severity: "error",
        message: `The ${name} feature has no ${rules.publicEntry}, its public entry.`,
        fix: `Create ${folderPath}/${rules.publicEntry}${rules.publicFiles.includes(rules.publicEntry) ? " and export from it what other features may use" : ""}.`,
      });
    }
    if (!inside.some((file) => matchesAnyGlob(file, rules.tests))) {
      findings.push({
        file: folderPath,
        line: null,
        rule: CHECK_RULES.moduleTest,
        severity: "error",
        message: `The ${name} feature has no test (${rules.tests.join(", ")}).`,
        fix: `Add a test in ${folderPath}/ that covers its success and failure paths.`,
      });
    }
    if (!record.features.includes(name)) {
      findings.push({
        file: folderPath,
        line: null,
        rule: CHECK_RULES.featureNotInRecord,
        severity: "warning",
        message: `The ${name} feature is not listed in ${ARCHITECTURE_RECORD_FILE}, so enforcement configs written per feature do not cover it.`,
        fix: `Add "${name}" to features in ${ARCHITECTURE_RECORD_FILE} and run npx praxiflow@${record.praxisVersion} sync (generators do both).`,
      });
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Anchors
// ---------------------------------------------------------------------------

export function checkAnchors(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  const map = toMap(files);
  const findings: Finding[] = [];
  for (const file of Object.keys(record.anchors).sort()) {
    const path = projectPath(record, file);
    const contents = map.get(path);
    for (const name of record.anchors[file]) {
      if (contents !== undefined && new RegExp(`@praxis:${name}(?![a-z0-9-])`).test(contents)) continue;
      findings.push({
        file: path,
        line: null,
        rule: CHECK_RULES.missingAnchor,
        severity: "error",
        message: contents === undefined
          ? `${path} is missing, so its anchor @praxis:${name} is gone.`
          : `${path} no longer has the anchor @praxis:${name}.`,
        fix: `Restore the \`@praxis:${name}\` comment where generators insert code (npx praxiflow@${record.praxisVersion} diff shows the original), or run doctor --fix.`,
      });
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Files outside every layer (warning)
// ---------------------------------------------------------------------------

/** The first line of a Python file that is more than an import, a docstring, a comment or __all__. */
function pythonCodeLine(source: string): number | undefined {
  // Texts, comments and what is in brackets keep only their line breaks.
  const breaks = (text: string) => text.replace(/[^\n]/g, "");
  let text = source.replace(/("""|''')[\s\S]*?\1|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g, breaks);
  for (let before = ""; before !== text;) [before, text] = [text, text.replace(/\([^()]*\)|\[[^[\]]*\]/g, breaks)];
  const index = text.split("\n").findIndex((line) => line.trim() !== "" && !/^(?:from\s+[\w.]+\s+import\b|import\s|__all__\s*(?::[^=]*)?\+?=\s*$)[^;]*$/.test(line));
  return index < 0 ? undefined : index + 1;
}

export function checkOutsideLayers(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  const findings: Finding[] = [];
  const legacy = record.architecture === "server" ? record.legacyModules ?? [] : [];
  for (const [path, relative, contents] of backendFiles(record, toMap(files))) {
    // pytest reads a conftest.py for the folders below it, so one for every feature's tests is above them.
    if (!isSource(record, relative) || layerForPath(record, relative) || /(^|\/)conftest\.py$/.test(relative)) continue;
    if (legacy.includes(relative)) {
      const line = pythonCodeLine(contents);
      if (line !== undefined) {
        findings.push({
          file: path,
          line,
          rule: CHECK_RULES.legacyModule,
          severity: "error",
          message: `${path} is there because something outside the code names it, so it may only import from the new place, and it has code of its own.`,
          fix: "Move the code to its layer and import it here.",
        });
      }
      continue;
    }
    // The packages those files are in.
    if (relative.endsWith("/__init__.py") && legacy.some((file) => file.startsWith(relative.slice(0, -"__init__.py".length))) && pythonCodeLine(contents) === undefined) continue;
    findings.push({
      file: path,
      line: null,
      rule: CHECK_RULES.outsideLayers,
      severity: "warning",
      message: `${path} is outside every layer in ${ARCHITECTURE_RECORD_FILE}, so no layer rule covers it.`,
      fix: `Move it into the layer it belongs to (${explainHint(record, path)}), or add its path to a layer in ${ARCHITECTURE_RECORD_FILE} and run praxiflow sync.`,
    });
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Supabase: row level security, verify_jwt, service-role key
// ---------------------------------------------------------------------------

/**
 * Blanks SQL comments, string literals and dollar-quoted bodies (keeping
 * newlines and quoted identifiers), so statements can be found by pattern
 * without matching text inside them.
 */
export function maskSql(sql: string): string {
  let out = "";
  let i = 0;
  const blank = (text: string) => text.replace(/[^\n]/g, " ");
  while (i < sql.length) {
    const rest = sql.slice(i);
    if (rest.startsWith("--")) {
      const end = sql.indexOf("\n", i);
      const stop = end === -1 ? sql.length : end;
      out += blank(sql.slice(i, stop));
      i = stop;
    } else if (rest.startsWith("/*")) {
      const end = sql.indexOf("*/", i + 2);
      const stop = end === -1 ? sql.length : end + 2;
      out += blank(sql.slice(i, stop));
      i = stop;
    } else if (sql[i] === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") j += 2;
        else if (sql[j] === "'") break;
        else j += 1;
      }
      const stop = Math.min(j + 1, sql.length);
      out += blank(sql.slice(i, stop));
      i = stop;
    } else if (sql[i] === '"') {
      const end = sql.indexOf('"', i + 1);
      const stop = end === -1 ? sql.length : end + 1;
      out += sql.slice(i, stop);
      i = stop;
    } else {
      const tag = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(rest);
      if (tag) {
        const end = sql.indexOf(tag[0], i + tag[0].length);
        const stop = end === -1 ? sql.length : end + tag[0].length;
        out += blank(sql.slice(i, stop));
        i = stop;
      } else {
        out += sql[i];
        i += 1;
      }
    }
  }
  return out;
}

const IDENT = String.raw`(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)`;
const QUALIFIED = String.raw`${IDENT}(?:\s*\.\s*${IDENT})?`;

function tableName(raw: string): { schema: string; name: string } {
  const parts = raw.split(/\s*\.\s*/).map((part) => (part.startsWith('"') ? part.slice(1, -1) : part.toLowerCase()));
  return parts.length === 2 ? { schema: parts[0], name: parts[1] } : { schema: "public", name: parts[0] };
}

interface TableState {
  file: string;
  line: number;
  rls: boolean;
}

/** Whether a migration was there before the project was adopted: it may be applied on a live database, so it never changes. */
const isOldMigration = (record: ArchitectureRecord, path: string): boolean => {
  const adopted = adoptedSupabase(record);
  return adopted !== undefined && (path.split("/").pop() as string) <= adopted.lastMigration;
};

const ADOPTED = "It was there when the project was adopted, so this is a note.";

/** The migration files, in the order Supabase applies them (by file name). It skips one whose name has no number in front. */
function migrationFiles(record: ArchitectureRecord, map: Files): string[] {
  const migrations = projectPath(record, record.contracts.migrations ?? "supabase/migrations");
  return sortedPaths(map).filter((path) => path.startsWith(`${migrations}/`) && /\/\d+_[^/]*\.sql$/.test(path));
}

/**
 * The tables the migrations leave behind ("schema.name" -> where each was
 * created and whether row level security is on), replaying create, enable /
 * disable row level security, rename, set schema and drop in file order.
 */
function migrationTables(record: ArchitectureRecord, map: Files): Map<string, TableState> {
  const tables = new Map<string, TableState>();
  const events = new RegExp(
    [
      String.raw`\bcreate\s+(?:(?:global|local)\s+)?(?<temp>temp(?:orary)?\s+)?(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?(?<created>${QUALIFIED})`,
      String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?<altered>${QUALIFIED})\s+(?<action>enable|disable)\s+row\s+level\s+security`,
      String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?<renamed>${QUALIFIED})\s+rename\s+to\s+(?<to>${IDENT})`,
      String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?<moved>${QUALIFIED})\s+set\s+schema\s+(?<schema>${IDENT})`,
      String.raw`\bdrop\s+table\s+(?:if\s+exists\s+)?(?<dropped>${QUALIFIED}(?:\s*,\s*${QUALIFIED})*)`,
    ].join("|"),
    "gi",
  );
  const key = (table: { schema: string; name: string }) => `${table.schema}.${table.name}`;
  for (const path of migrationFiles(record, map)) {
    const sql = maskSql(map.get(path) as string);
    for (const match of sql.matchAll(events)) {
      const groups = match.groups ?? {};
      if (groups.created) {
        if (groups.temp) continue;
        tables.set(key(tableName(groups.created)), { file: path, line: lineOf(sql, match.index ?? 0), rls: false });
      } else if (groups.altered) {
        const state = tables.get(key(tableName(groups.altered)));
        if (state) state.rls = groups.action.toLowerCase() === "enable";
      } else if (groups.renamed) {
        const from = tableName(groups.renamed);
        const state = tables.get(key(from));
        if (state) {
          tables.delete(key(from));
          tables.set(key({ schema: from.schema, name: tableName(groups.to).name }), state);
        }
      } else if (groups.moved) {
        const from = tableName(groups.moved);
        const state = tables.get(key(from));
        if (state) {
          tables.delete(key(from));
          tables.set(key({ schema: tableName(groups.schema).name, name: from.name }), state);
        }
      } else if (groups.dropped) {
        for (const name of groups.dropped.split(/\s*,\s*/)) tables.delete(key(tableName(name)));
      }
    }
  }
  return tables;
}

/** The tables the migrations leave behind, qualified ("public.orders"), sorted. */
export function supabaseMigrationTables(record: ArchitectureRecord, files: ProjectFiles): string[] {
  return [...migrationTables(record, toMap(files)).keys()].sort();
}

export function checkSupabaseRls(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  if (backendKind(record) !== "supabase") return [];
  const map = toMap(files);
  const tables = migrationTables(record, map);
  // What was open on the day of the adoption, by the migrations of that day alone.
  const before = adoptedSupabase(record) ? migrationTables(record, new Map([...map].filter(([path]) => isOldMigration(record, path)))) : new Map<string, TableState>();
  const findings: Finding[] = [];
  for (const name of [...tables.keys()].sort()) {
    const state = tables.get(name) as TableState;
    if (state.rls || !name.startsWith("public.")) continue;
    const old = isOldMigration(record, state.file) && before.get(name)?.rls === false;
    findings.push({
      file: state.file,
      line: state.line,
      rule: CHECK_RULES.supabaseRls,
      severity: old ? "info" : "error",
      message: `Table ${name} does not have row level security enabled.${old ? ` ${ADOPTED}` : ""}`,
      fix: `Add a new migration with \`alter table ${name} enable row level security;\` and its policies (or \`revoke all on ${name} from public, anon, authenticated;\` if it is not a client API). Never edit an applied migration.`,
    });
  }
  return findings;
}

/** The labels every migration header carries (patterns 1.3): what it does, why, and whether and how it is reversible. */
export const MIGRATION_HEADER_LABELS = ["What", "Why", "Reversible"] as const;

/** The comment lines before a migration's first statement. */
function leadingComments(sql: string): string {
  const lines: string[] = [];
  for (const line of sql.split(/\r?\n/)) {
    const text = line.trim();
    if (text === "" || text.startsWith("--")) lines.push(text);
    else break;
  }
  return lines.join("\n");
}

/** Every migration starts with the header `praxiflow add migration` writes; a warning, as patterns 1.3 says. */
export function checkSupabaseMigrationHeaders(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  if (backendKind(record) !== "supabase") return [];
  const map = toMap(files);
  const findings: Finding[] = [];
  const old: string[] = [];
  for (const path of migrationFiles(record, map)) {
    const header = leadingComments(map.get(path) as string);
    const missing = MIGRATION_HEADER_LABELS.filter((label) => !new RegExp(`^--\\s*${label}\\b[^:\\n]*:`, "im").test(header));
    if (missing.length === 0) continue;
    if (isOldMigration(record, path)) {
      old.push(path);
      continue;
    }
    findings.push({
      file: path,
      line: 1,
      rule: CHECK_RULES.supabaseMigrationHeader,
      severity: "warning",
      message: `${path} has no header line for ${missing.join(", ")}: a migration says what it does, why, and whether it is reversible and how.`,
      fix: `Add comment lines at the top: \`-- What: …\`, \`-- Why: …\` and \`-- Reversible: yes (how) | no (why)\`. praxiflow add migration <name> writes them for a new migration.`,
    });
  }
  // One note for all of them: there may be hundreds, and this is read after every change.
  if (old.length) {
    findings.push({
      file: old[0],
      line: 1,
      rule: CHECK_RULES.supabaseMigrationHeader,
      severity: "info",
      message: `${old.length} migration${old.length === 1 ? "" : "s"} up to ${adoptedSupabase(record)!.lastMigration} ${old.length === 1 ? "has" : "have"} no header that says what a migration does, why, and whether it is reversible. They were there when the project was adopted, so this is a note.`,
      fix: "Nothing: an applied migration never changes. New ones have the header.",
    });
  }
  return findings;
}

/**
 * types/database.ts lists every public table the migrations create. The full
 * comparison (supabase gen types against the migrated database) runs in
 * verify; this is the check that needs no database.
 */
export function checkSupabaseTypes(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  if (backendKind(record) !== "supabase") return [];
  const map = toMap(files);
  const typesPath = projectPath(record, record.contracts.types ?? "types/database.ts");
  const types = map.get(typesPath);
  if (types === undefined) return [];
  const findings: Finding[] = [];
  const tables = migrationTables(record, map);
  for (const name of [...tables.keys()].sort()) {
    if (!name.startsWith("public.")) continue;
    const table = name.slice("public.".length);
    const quoted = table.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // supabase gen types writes unformatted TypeScript: a table's key may follow "}," on the same line.
    if (new RegExp(`(?:^|[\\s,{])"?${quoted}"?: \\{`).test(types)) continue;
    const state = tables.get(name) as TableState;
    findings.push({
      file: typesPath,
      line: null,
      rule: CHECK_RULES.supabaseTypesStale,
      severity: "error",
      message: `${typesPath} has no type for ${name}, which ${state.file}:${state.line} creates: the generated types are stale.`,
      fix: `With the local stack running, regenerate the types (${record.commands.types ?? "supabase gen types --lang typescript --schema public > " + typesPath}) and commit ${typesPath}.`,
    });
  }
  return findings;
}

interface FunctionConfig {
  name: string;
  line: number;
}

/** Functions whose config.toml block sets verify_jwt = false. */
export function functionsWithoutJwt(toml: string): FunctionConfig[] {
  const result: FunctionConfig[] = [];
  let current: string | undefined;
  toml.split("\n").forEach((raw, index) => {
    const text = raw.replace(/\s+#.*$/, "");
    const section = /^\s*\[\s*([^\]]+?)\s*\]\s*$/.exec(text);
    if (section) {
      const parts = /^functions\s*\.\s*(?:"([^"]+)"|([A-Za-z0-9_-]+))$/.exec(section[1]);
      current = parts ? parts[1] ?? parts[2] : undefined;
      return;
    }
    if (current && /^\s*verify_jwt\s*=\s*false\s*$/.test(text)) result.push({ name: current, line: index + 1 });
  });
  return result;
}

/** Whether index.ts calls a verifier imported from _shared/auth.ts, or is marked public with a reason. */
export function hasVerifier(source: string): boolean {
  if (/@praxis:public[ \t]+\S/.test(source)) return true;
  const names: string[] = [];
  const imports = /import\s*\{([^}]*)\}\s*from\s*["'][^"']*_shared\/auth(?:\.ts)?["']/g;
  for (const match of source.matchAll(imports)) {
    for (const part of match[1].split(",")) {
      const alias = part.trim().split(/\s+as\s+/);
      const imported = alias[0]?.trim();
      const local = (alias[1] ?? alias[0])?.trim();
      if (imported && local && /^verify[A-Z]/.test(imported)) names.push(local);
    }
  }
  return names.some((name) => new RegExp(`\\b${name}\\s*\\(`).test(source.replace(imports, "")));
}

export function checkSupabaseVerifyJwt(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  if (backendKind(record) !== "supabase") return [];
  const map = toMap(files);
  const configPath = projectPath(record, record.contracts.config ?? "supabase/config.toml");
  const toml = map.get(configPath);
  if (toml === undefined) return [];
  const functionsRoot = projectPath(record, record.moduleRules.root);
  const findings: Finding[] = [];
  for (const fn of functionsWithoutJwt(toml)) {
    const entry = `${functionsRoot}/${fn.name}/${record.moduleRules.publicEntry ?? "index.ts"}`;
    const source = map.get(entry);
    if (source !== undefined && hasVerifier(source)) continue;
    const before = adoptedSupabase(record)?.functions[fn.name];
    // Open before the adoption, and still there: how it checks its caller is the project's own.
    const old = source !== undefined && before?.verifyJwt === false;
    findings.push({
      file: configPath,
      line: fn.line,
      rule: CHECK_RULES.supabaseVerifyJwt,
      severity: old ? "info" : "error",
      message: old
        ? `Function ${fn.name} sets verify_jwt = false and calls no verifier from _shared/auth.ts. ${ADOPTED} Make sure that it checks its caller itself.`
        : before?.verifyJwt
        ? `Function ${fn.name} was called with a verified JWT only when the project was adopted. Now it sets verify_jwt = false, and ${entry} calls no verifier from _shared/auth.ts.`
        : source === undefined
        ? `Function ${fn.name} sets verify_jwt = false, and ${entry} does not exist to verify its caller.`
        : `Function ${fn.name} sets verify_jwt = false, but ${entry} calls no verifier from _shared/auth.ts and has no @praxis:public marker.`,
      fix: `In ${entry}, call verifyWebhookSecret, verifyStandardWebhook or the operator check from _shared/auth.ts before any work, or add \`// @praxis:public <reason>\` with a rate limit; otherwise set verify_jwt = true.`,
    });
  }
  return findings;
}

// Matches the key inside any identifier, so bundler-prefixed names such as
// VITE_SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY and
// PUBLIC_SUPABASE_SERVICE_ROLE_KEY are caught (`\b` does not match after `_`),
// plus camelCase (serviceRoleKey) and the bare `service_role` role name.
const SERVICE_ROLE = /(?<![A-Za-z0-9])service_role(?![A-Za-z0-9])|service_?role_?key/i;
const FRONTEND_SOURCE = /\.(?:[cm]?[jt]sx?|vue|astro|svelte|html)$/;

export function checkSupabaseServiceRole(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  if (backendKind(record) !== "supabase" || record.frontend === null) return [];
  const map = toMap(files);
  const frontend = normalizePath(record.frontend);
  const findings: Finding[] = [];
  for (const path of sortedPaths(map)) {
    if (frontend && !path.startsWith(`${frontend}/`)) continue;
    if (!FRONTEND_SOURCE.test(path) || /(^|\/)node_modules\//.test(path)) continue;
    // A frontend at the project root shares it with the backend: skip the backend's layers.
    const relative = backendRelative(record, path);
    if (!frontend && relative !== undefined && layerForPath(record, relative)) continue;
    (map.get(path) as string).split("\n").forEach((text, index) => {
      if (!SERVICE_ROLE.test(text)) return;
      findings.push({
        file: path,
        line: index + 1,
        rule: CHECK_RULES.supabaseServiceRole,
        severity: "error",
        message: `${path} references the service-role key; anything in frontend code reaches the browser.`,
        fix: "Remove it. Do the privileged step in an Edge Function or a security definer RPC, and call that with the user's session.",
      });
    });
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Convex: @praxis:auth markers
// ---------------------------------------------------------------------------

const AUTH_MODES = ["user", "webhook", "operator", "public"] as const;
const PUBLIC_REGISTRATION = /^\s*export\s+const\s+([A-Za-z_$][\w$]*)\s*=\s*(query|mutation|action|httpAction)\s*[(<]/;
const HTTP_ROUTE = /^\s*http\s*\.\s*route\s*\(/;
const MARKER = /@praxis:auth(?:[ \t]+([a-z]+))?(?:[ \t]+(\S.*?))?\s*(?:\*\/)?\s*$/;

/** The marker in the comment block directly above a line, if any. */
function markerAbove(lines: string[], index: number): { mode?: string; reason?: string } | undefined {
  for (let i = index - 1; i >= 0; i -= 1) {
    const text = lines[i].trim();
    if (!/^(?:\/\/|\/\*|\*)/.test(text)) return undefined;
    const match = MARKER.exec(text);
    if (match) return { mode: match[1], reason: match[2] };
  }
  return undefined;
}

/** The lines of a declaration: up to the next top-level declaration or route. */
function declarationBody(lines: string[], index: number): string {
  const body = [lines[index]];
  for (let i = index + 1; i < lines.length; i += 1) {
    if (/^(?:export\s|http\s*\.\s*route\s*\(|const\s|function\s)/.test(lines[i])) break;
    body.push(lines[i]);
  }
  return body.join("\n");
}

/** "POST /hooks" of an http.route({ path: "/hooks", method: "POST", ... }), as the record names it. */
function routeName(body: string): string {
  const value = (key: string) => new RegExp(`\\b${key}\\s*:\\s*["'\`]([^"'\`]*)`).exec(body)?.[1];
  const prefix = value("pathPrefix");
  return `${value("method") ?? ""} ${prefix === undefined ? value("path") ?? "" : `${prefix}*`}`;
}

const MODE_CHECKS: Readonly<Record<string, { test: RegExp; needs: string }>> = {
  user: { test: /\brequire(?:User|Role|Permission)\s*\(/, needs: "requireUser(ctx) (or requireRole) as its first call" },
  webhook: { test: /\bverify(?:WebhookSecret|StandardWebhook)\s*\(/, needs: "verifyWebhookSecret or verifyStandardWebhook before anything else" },
  operator: { test: /\brequireOperator\s*\(/, needs: "requireOperator(request, secret) before anything else (or make it an internal function run with npx convex run)" },
};

export function checkConvexAuthMarkers(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  if (backendKind(record) !== "convex") return [];
  const map = toMap(files);
  const root = projectPath(record, record.moduleRules.root);
  // A folder that only holds functions from before an adoption is no feature, and is read all the same.
  const skipped = record.moduleRules.exclude.filter((name) => name.startsWith("_")).map((name) => `${root}/${name}/`);
  const findings: Finding[] = [];
  for (const path of sortedPaths(map)) {
    if (!path.startsWith(`${root}/`) || !path.endsWith(".ts") || path.endsWith(".d.ts")) continue;
    if (skipped.some((prefix) => path.startsWith(prefix))) continue;
    const relative = backendRelative(record, path) as string;
    if (isTest(record, relative)) continue;
    const lines = (map.get(path) as string).split("\n");
    lines.forEach((text, index) => {
      const registration = PUBLIC_REGISTRATION.exec(text);
      const route = HTTP_ROUTE.test(text);
      if (!registration && !route) return;
      const what = registration ? `${registration[2]} ${registration[1]}` : "this HTTP route";
      const marker = markerAbove(lines, index);
      const old = registration ? isAdopted(record, relative, registration[1], registration[2]) : isAdopted(record, relative, routeName(declarationBody(lines, index)), "httpAction");
      const finding = (message: string, fix: string): Finding => ({
        file: path,
        line: index + 1,
        rule: CHECK_RULES.convexAuthMarker,
        severity: old ? "info" : "error",
        message,
        fix,
      });
      if (!marker) {
        findings.push(finding(
          `${what} has no @praxis:auth marker, so nothing records who may call it.`,
          "Add `// @praxis:auth user|webhook|operator|public <reason>` directly above it, and make the code match (user: requireUser(ctx) first; webhook: a verifier first; or make it an internal function).",
        ));
        return;
      }
      if (!marker.mode || !(AUTH_MODES as readonly string[]).includes(marker.mode)) {
        findings.push(finding(
          `${what} has an @praxis:auth marker without a valid mode (${marker.mode ?? "none"}).`,
          `Use one of: ${AUTH_MODES.join(", ")}.`,
        ));
        return;
      }
      if (marker.mode === "public" && !marker.reason) {
        findings.push(finding(
          `${what} is marked public without a reason.`,
          "Write why it is public after the mode (`// @praxis:auth public <reason>`), and rate-limit it per hashed IP and target.",
        ));
        return;
      }
      const check = MODE_CHECKS[marker.mode];
      const body = declarationBody(lines, index);
      const inline = registration ? true : /\bhttpAction\s*\(/.test(body);
      if (check && inline && !check.test.test(body)) {
        findings.push(finding(
          `${what} is marked @praxis:auth ${marker.mode} but does not call ${check.needs}.`,
          `Call ${check.needs}, or change the marker to the mode the code implements.`,
        ));
      }
    });
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Gin: package imports against the layers, and data access in modules
// ---------------------------------------------------------------------------

/** The imports of a Go file, with the 1-based line of each. Comments are skipped. */
export function goImports(source: string): Array<{ path: string; line: number }> {
  const imports: Array<{ path: string; line: number }> = [];
  const lines = source.split("\n");
  let block = false;
  lines.forEach((raw, index) => {
    const text = raw.replace(/\/\/.*$/, "").trim();
    if (block) {
      if (text.startsWith(")")) {
        block = false;
        return;
      }
      const match = /^(?:[A-Za-z_.][\w.]*\s+)?"([^"]+)"/.exec(text);
      if (match) imports.push({ path: match[1], line: index + 1 });
      return;
    }
    if (/^import\s*\($/.test(text)) {
      block = true;
      return;
    }
    const single = /^import\s+(?:[A-Za-z_.][\w.]*\s+)?"([^"]+)"/.exec(text);
    if (single) imports.push({ path: single[1], line: index + 1 });
  });
  return imports;
}

/**
 * The layer rules as Go sees them (spec 10.4, Gin): every import of one of the
 * project's packages must be one the importing layer's mayImport allows, and in
 * a feature module only the files moduleRules.dataAccess names (repository.go)
 * may import the database. go-arch-lint checks the same layers; this check runs
 * in doctor --architecture without the tool and names the line.
 */
export function checkGoImports(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  if (backendKind(record) !== "gin") return [];
  const map = toMap(files);
  const goMod = map.get(projectPath(record, "go.mod"));
  const module = goMod ? /^module\s+(\S+)/m.exec(goMod)?.[1] : undefined;
  if (!module) return [];
  const rules = record.moduleRules;
  const dataTargets = (rules.dataAccess?.targets ?? []).map((target) => (target.startsWith("internal/") || target.startsWith("db/") ? `${module}/${target}` : target));
  const findings: Finding[] = [];
  for (const [path, relative, contents] of backendFiles(record, map)) {
    if (!relative.endsWith(".go") || !isSource(record, relative) || isTest(record, relative)) continue;
    const layer = layerForPath(record, relative);
    if (!layer) continue;
    const inModule = layer.id === rules.layer;
    const base = relative.split("/").pop() as string;
    for (const item of goImports(contents)) {
      if (item.path.startsWith(`${module}/`)) {
        const target = layerForPath(record, `${item.path.slice(module.length + 1)}/package.go`);
        if (target && importAccess(layer, target.id) === "none") {
          findings.push({
            file: path,
            line: item.line,
            rule: CHECK_RULES.layerImport,
            severity: "error",
            message: `${path} is in the ${layer.id} layer and imports ${item.path} (the ${target.id} layer); ${layer.id} may import ${layer.mayImport.length ? layer.mayImport.join(", ") : "no other layer"}.`,
            fix: `Move the code that needs ${target.id} into a layer that may use it, or have ${layer.id} define an interface that cmd/api fills with the ${target.id} implementation (${explainHint(record, path)}).`,
          });
          continue;
        }
      }
      if (inModule && rules.dataAccess && !rules.dataAccess.allowedIn.includes(base)
        && dataTargets.some((target) => item.path === target || item.path.startsWith(`${target}/`))) {
        findings.push({
          file: path,
          line: item.line,
          rule: CHECK_RULES.dataAccess,
          severity: "error",
          message: `${path} imports ${item.path}; in a feature module only ${rules.dataAccess.allowedIn.join(", ")} touches the database.`,
          fix: "Add a repository method in repository.go and call it from the service (handler.go -> service.go -> repository.go).",
        });
      }
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Convex: the database only in handler.ts; validators on public functions
// ---------------------------------------------------------------------------

/**
 * Database access in source text, however the context is named: `x.db`,
 * `x?.db`, `x["db"]`, and `db` in a destructuring. The project's ESLint rule
 * praxis/no-db-outside-handler is the full check (it also follows types);
 * this is the one doctor --architecture and verify run without the
 * project's dependencies.
 */
const DATABASE_ACCESS = /\.\s*db\b|\[\s*["'`]db["'`]\s*\]|[{,]\s*db\s*[,}:=]/;
/**
 * What only a Convex database has, for one handed on under another name: `store.query("tasks")`,
 * `store.insert("tasks", ...)`, `.withIndex(...)`. Another client's `pool.query("SELECT 1")` names no table.
 */
const DATABASE_CALL = /\.\s*query\s*\(\s*(["'`])\w+\1\s*\)|\.\s*insert\s*\(\s*(["'`])\w+\2\s*,|\.\s*with(?:Search)?Index\s*\(/;
/** The two foundation stores that own the private tables. */
const CONVEX_STORES = ["_shared/rateLimit.ts", "_shared/idempotency.ts"];

/** The code of a line with comments and string contents blanked, keeping its length. */
function codeLines(source: string): string[] {
  const blanked = source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "))
    .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, (text) => text.replace(/[^\n]/g, " "))
    .replace(/\/\/.*$/gm, (comment) => " ".repeat(comment.length));
  return blanked.split("\n");
}

function convexSourceFiles(record: ArchitectureRecord, map: Files): Array<{ path: string; relative: string; source: string }> {
  const root = projectPath(record, record.moduleRules.root);
  const skipped = record.moduleRules.exclude.filter((name) => name.startsWith("_") && name !== "_shared").map((name) => `${root}/${name}/`);
  const result: Array<{ path: string; relative: string; source: string }> = [];
  for (const path of sortedPaths(map)) {
    if (!path.startsWith(`${root}/`) || !/\.[cm]?[jt]sx?$/.test(path) || path.endsWith(".d.ts")) continue;
    if (skipped.some((prefix) => path.startsWith(prefix))) continue;
    const relative = backendRelative(record, path) as string;
    if (isTest(record, relative)) continue;
    result.push({ path, relative: path.slice(root.length + 1), source: map.get(path) as string });
  }
  return result;
}

export function checkConvexDataAccess(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  if (backendKind(record) !== "convex") return [];
  const map = toMap(files);
  const allowed = record.moduleRules.dataAccess?.allowedIn ?? ["handler.ts"];
  const findings: Finding[] = [];
  for (const file of convexSourceFiles(record, map)) {
    const name = file.relative.split("/").pop() as string;
    const inFeature = file.relative.includes("/") && !file.relative.startsWith("_shared/");
    if (inFeature && allowed.includes(name)) continue;
    if (CONVEX_STORES.includes(file.relative)) continue;
    const feature = inFeature ? file.relative.split("/")[0] : undefined;
    const lines = codeLines(file.source);
    const reached = lines.some((text) => DATABASE_ACCESS.test(text));
    const masked = maskSource(file.source, "typescript");
    const code = masked.code.split("\n");
    (reached ? lines : masked.text.split("\n")).forEach((text, index) => {
      const match = (reached ? DATABASE_ACCESS : DATABASE_CALL).exec(text);
      // In the code, not inside a string.
      if (!match || (!reached && code[index][match.index] !== ".")) return;
      const what = match[0].trim().replace(/\s*\(.*$/, "(...)");
      const action = name === "actions.ts" || /\b(?:httpAction|internalAction|action)\s*\(/.test(file.source);
      findings.push({
        file: file.path,
        line: index + 1,
        rule: CHECK_RULES.convexDbOutsideHandler,
        severity: reached ? "error" : passedDatabaseSeverity(record),
        message: action
          ? `${file.path} reaches the database (${what}) in an action or HTTP action, which has no transaction and must not use ctx.db.`
          : `${file.path} reaches the database (${what}) outside ${feature ? `${feature}/handler.ts` : "a feature's handler.ts"}.`,
        fix: action
          ? `Move the read or write into ${feature ?? "<feature>"}/handler.ts, expose it as an internal query or mutation in ${feature ?? "<feature>"}/internal.ts, and call that with ctx.runQuery / ctx.runMutation.`
          : `Move the database code into ${feature ?? "<feature>"}/handler.ts and call that function from here; handler.ts is the only file that uses ctx.db.`,
      });
    });
  }
  return findings;
}

const REGISTRATION = /^\s*export\s+const\s+([A-Za-z_$][\w$]*)\s*=\s*(query|mutation|action|internalQuery|internalMutation|internalAction)\s*\(\s*\{/;

export function checkConvexValidators(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  if (backendKind(record) !== "convex") return [];
  const map = toMap(files);
  const findings: Finding[] = [];
  for (const file of convexSourceFiles(record, map)) {
    const lines = file.source.split("\n");
    lines.forEach((text, index) => {
      const match = REGISTRATION.exec(text);
      if (!match) return;
      const body = declarationBody(lines, index);
      const missing = ["args", "returns"].filter((key) => !new RegExp(`^\\s{2}${key}\\s*:`, "m").test(body) && !new RegExp(`[{,]\\s*${key}\\s*:`).test(text));
      if (missing.length === 0) return;
      const publicFunction = !match[2].startsWith("internal");
      findings.push({
        file: file.path,
        line: index + 1,
        rule: CHECK_RULES.convexValidators,
        severity: isAdopted(record, backendRelative(record, file.path) ?? file.path, match[1], match[2]) ? "info" : publicFunction ? "error" : "warning",
        message: `${match[2]} ${match[1]} declares no ${missing.join(" or ")} validator${missing.length === 2 ? "s" : ""}${!publicFunction ? "" : missing.length === 2 ? ", so any client can send it anything and read back whatever it returns" : missing[0] === "args" ? ", so any client can send it anything" : ", so nothing checks what clients read back"}.`,
        fix: `Add ${missing.map((key) => (key === "args" ? "args: { ... } (v.* validators for every argument)" : "returns: <validator> (v.null() when it returns nothing)")).join(" and ")} to ${match[1]}.`,
      });
    });
  }
  return findings;
}

// ---------------------------------------------------------------------------
// All checks
// ---------------------------------------------------------------------------

/** Every architecture check that applies to the record, sorted by file, line and rule. */
export function runArchitectureChecks(record: ArchitectureRecord, files: ProjectFiles): Finding[] {
  const map = toMap(files);
  const findings = [
    ...checkEnvOutsideConfig(record, map),
    ...checkModules(record, map),
    ...checkAnchors(record, map),
    ...checkOutsideLayers(record, map),
    ...checkSupabaseRls(record, map),
    ...checkSupabaseVerifyJwt(record, map),
    ...checkSupabaseServiceRole(record, map),
    ...checkSupabaseMigrationHeaders(record, map),
    ...checkSupabaseTypes(record, map),
    ...checkConvexAuthMarkers(record, map),
    ...checkGoImports(record, map),
    ...checkExpressImports(record, map),
    ...checkPassedDatabase(record, map),
    ...checkConvexDataAccess(record, map),
    ...checkConvexValidators(record, map),
    ...checkDuplicateFunctions(record, map),
  ];
  return findings.sort(compareFindings);
}

export function compareFindings(a: Finding, b: Finding): number {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  const lineA = a.line ?? 0;
  const lineB = b.line ?? 0;
  if (lineA !== lineB) return lineA - lineB;
  if (a.rule !== b.rule) return a.rule < b.rule ? -1 : 1;
  return a.message < b.message ? -1 : a.message > b.message ? 1 : 0;
}
