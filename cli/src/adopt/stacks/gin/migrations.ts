import path from "node:path";
import type { MigrationToolInfo } from "../../../foundation/types";
import { MIGRATION_TOOLS } from "../../../lifecycle/goProject";

/*
 * Which migration tool a Go project uses, where its files are, and how adopt
 * runs that tool. The project keeps it, with its own table: a live database
 * knows only what that table says.
 */

export type ToolName = MigrationToolInfo["name"];
export const TOOL_NAMES: Readonly<Record<ToolName, string>> = { goose: "goose", "golang-migrate": "golang-migrate" };

/** Tools that are not supported, by module, by a file they need, or by what is in their files. */
const OTHER_TOOLS: ReadonlyArray<{ name: string; module?: RegExp; file?: RegExp; text?: RegExp }> = [
  { name: "Atlas", module: /^ariga\.io\/atlas/, file: /(^|\/)atlas\.(hcl|sum)$/ },
  { name: "tern", module: /^github\.com\/jackc\/tern/, file: /(^|\/)tern\.conf$/, text: /^---- create above \/ drop below ----/m },
  { name: "dbmate", module: /^github\.com\/amacneil\/dbmate/, text: /^-- migrate:up/m },
  { name: "sql-migrate", module: /^github\.com\/rubenv\/sql-migrate/, text: /^-- \+migrate Up/m },
  { name: "gormigrate", module: /^github\.com\/go-gormigrate\// },
  { name: "Flyway", file: /(^|\/)(flyway\.(conf|toml)|V\d+(_\d+)*__[^/]+\.sql)$/ },
  { name: "Liquibase", file: /(^|\/)liquibase\.properties$/, text: /^--liquibase formatted sql/m },
  { name: "Sqitch", file: /(^|\/)sqitch\.plan$/ },
  { name: "darwin", module: /^github\.com\/(GuiaBolso|ardanlabs)\/darwin/ },
];

export interface FoundMigrations {
  tool?: ToolName;
  /** The name of one that is not supported. */
  other?: string;
  /** Folder to its files, those that apply something. */
  folders: Map<string, string[]>;
}

const GOOSE = /^--\s*\+goose\s+Up\b/im;

export function findMigrations(files: ReadonlyMap<string, string>, modules: ReadonlySet<string>): FoundMigrations {
  const folders = new Map<string, string[]>();
  const add = (file: string) => folders.set(path.posix.dirname(file), [...(folders.get(path.posix.dirname(file)) ?? []), path.posix.basename(file)].sort((a, b) => order(a, b)));
  const sql = [...files].filter(([file]) => file.endsWith(".sql") && !/(^|\/)(testdata|vendor|node_modules)\//.test(file));
  const [goose, pairs] = [sql.filter(([file, text]) => /(^|\/)\d+_[^/]+\.sql$/.test(file) && GOOSE.test(text)), sql.filter(([file]) => /(^|\/)\d+_[^/]+\.up\.sql$/.test(file))];
  const uses = (name: ToolName) => [...modules].some((item) => item.startsWith(MIGRATION_TOOLS[name].module.replace(/\/v\d+$/, "")));
  const other = OTHER_TOOLS.find(({ module, file, text }) => [...modules].some((item) => module?.test(item)) || [...files.keys()].some((item) => file?.test(item)) || sql.some(([, contents]) => text?.test(contents)));
  if (goose.length && (uses("goose") || !pairs.length)) {
    for (const [file] of goose) add(file);
    return { tool: "goose", folders };
  }
  if (other) return { other: other.name, folders };
  if (pairs.length) {
    for (const [file] of pairs) add(file);
    return { tool: "golang-migrate", folders };
  }
  return { ...(uses("goose") ? { tool: "goose" as const } : uses("golang-migrate") ? { tool: "golang-migrate" as const } : {}), folders };
}

export const versionOf = (file: string): bigint => BigInt(/^(\d+)/.exec(path.posix.basename(file))?.[1] ?? "0");
const order = (a: string, b: string) => (versionOf(a) < versionOf(b) ? -1 : versionOf(a) > versionOf(b) ? 1 : 0);

/** The table a project tells its tool to use, when the code says another than the default. */
export function migrationTable(code: string, tool: ToolName): string | undefined {
  const found = tool === "goose"
    ? /\bSetTableName\(\s*"([^"]+)"/.exec(code)?.[1] ?? /\bWithTableName\(\s*"([^"]+)"/.exec(code)?.[1] ?? /\bNewStore\(\s*[\w.]*Postgres\w*\s*,\s*"([^"]+)"/.exec(code)?.[1]
    : /\bMigrationsTable:\s*"([^"]+)"/.exec(code)?.[1] ?? /\bx-migrations-table=([\w.]+)/.exec(code)?.[1];
  return found === undefined || found === (tool === "goose" ? "goose_db_version" : "schema_migrations") ? undefined : found.replace(/"/g, "");
}

/** The code applies the migrations itself, so the application may do it as it starts. */
export const appliesMigrations = (code: string): boolean =>
  /\bgoose\.(Up|UpContext|UpTo|Run|RunContext|RunWithOptions\w*)\(|\bgoose\.NewProvider\(|\bmigrate\.New(With\w+)?\(/.test(code);

/**
 * The tool's own command line, at the version the project uses: a project that
 * applies its migrations with the library has no command of its own. `to` is
 * the last migration to apply.
 */
export function toolCommand({ name, table, folder, version, to }: { name: ToolName; table?: string; folder: string; version?: string; to?: string }, database: string): string[] {
  const { module, version: pinned } = MIGRATION_TOOLS[name];
  if (name === "goose") {
    // Without the drivers of other databases, which take minutes to compile.
    const without = ["azuresql", "clickhouse", "libsql", "mssql", "mysql", "sqlite3", "turso", "vertica", "ydb"].map((item) => `no_${item}`).join(",");
    return ["go", "run", `-tags=${without}`, `${module}/cmd/goose@${version ?? pinned}`, "-dir", folder, ...(table ? ["-table", table] : []), "postgres", database, ...(to ? ["up-to", to] : ["up"])];
  }
  const quoted = table?.includes(".") ? `${table.split(".").map((part) => `"${part}"`).join(".")}` : undefined;
  const address = table ? `${database}${database.includes("?") ? "&" : "?"}x-migrations-table=${encodeURIComponent(quoted ?? table)}${quoted ? "&x-migrations-table-quoted=true" : ""}` : database;
  return ["go", "run", "-tags=postgres", `${module}/cmd/migrate@${version ?? pinned}`, "-path", folder, "-database", address, ...(to ? ["goto", to] : ["up"])];
}
