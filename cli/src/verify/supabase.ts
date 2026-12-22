import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { readDotenv, throwawaySecret } from "./compose";
import type { CommandSpec, Finding, VerifyContext } from "./types";
import type { VerifyProject } from "./project";
import { capabilityFunctionEnv, withoutUnreachableIssuers } from "./supabaseProbes";

/**
 * The local Supabase stack for `praxiflow verify` (patterns 1.10).
 *
 * Verify never starts the project's own `supabase/` folder as it is: that
 * would bind the fixed ports in config.toml (54321, 54322, ...) and reuse the
 * containers of a stack the person may be running. It copies `supabase/` to
 * a temporary folder of its own, gives the copy its own project_id
 * (`praxis-verify-<name>`, so its containers are separate) and a free
 * loopback port for every `*port = n` setting, and runs every Supabase CLI
 * command with `--workdir` pointing at the copy. The copy is removed at the
 * end of the run, with the stack (`supabase stop --no-backup`).
 *
 * Edge Functions are served with an env file verify writes beside the copy:
 * every name supabase/.env.example declares, with a throwaway value for the
 * secret-like names it leaves empty. The person's .env.*.local files are
 * never read, so a verify run cannot send real email or call a real provider.
 */

export const SUPABASE_FOLDER = "supabase";

/**
 * The services `supabase start` leaves out for verify: dashboards, logging,
 * the pooler and image resizing, and the edge runtime, which the runtime
 * phase starts itself with `supabase functions serve` and verify's env file
 * (a runtime started by `supabase start` would answer without it).
 */
export const EXCLUDED_SERVICES = ["studio", "imgproxy", "logflare", "vector", "supavisor", "edge-runtime"] as const;

/** A started (or starting) local stack. */
export interface SupabaseStack {
  /** The temporary folder that holds the copy (`<workdir>/supabase`). */
  workdir: string;
  projectId: string;
  /** The API gateway (Data API, Auth, Storage, Functions), http://127.0.0.1:<port>. */
  apiUrl: string;
  /** The database's published port. */
  dbPort: number;
  /** Every port the copy's config.toml publishes, by "<section>.<key>" (local_smtp.port is Mailpit's web API). */
  ports: Record<string, number>;
  /** From `supabase status -o json`, once the stack is up. */
  keys?: SupabaseKeys;
  /** The env file the functions are served with. */
  envFile: string;
  /** Unregisters the Ctrl-C cleanup. */
  release?: () => void;
}

export interface SupabaseKeys {
  anonKey: string;
  serviceRoleKey: string;
  publishableKey?: string;
  secretKey?: string;
  dbUrl?: string;
}

/** The project's own binary (node_modules/.bin/<name>, pinned in package.json), else the one on PATH. */
export function projectBinary(project: VerifyProject, name: "supabase" | "deno"): string {
  const local = path.join(project.root, "node_modules", ".bin", name);
  return existsSync(local) ? local : name;
}

/** A Supabase CLI command against the copy. */
export function supabaseCommand(context: VerifyContext, stack: Pick<SupabaseStack, "workdir">, args: string[]): CommandSpec {
  return {
    command: projectBinary(context.project, "supabase"),
    args: [...args, "--workdir", stack.workdir],
    cwd: context.project.root,
    display: `supabase ${args.join(" ")}`,
    env: { NO_COLOR: "1", DO_NOT_TRACK: "1" },
  };
}

/** The Deno config every Edge Function check runs with (supabase/functions/deno.json). */
export const DENO_CONFIG = "supabase/functions/deno.json";

export function denoCommand(context: VerifyContext, args: string[]): CommandSpec {
  return {
    command: projectBinary(context.project, "deno"),
    args,
    cwd: context.project.root,
    display: `deno ${args.join(" ")}`,
    env: { NO_COLOR: "1", DENO_NO_UPDATE_CHECK: "1" },
  };
}

/**
 * The Supabase CLI cuts project_id at 40 characters (maxProjectIdLength) when
 * it names containers (supabase_db_<id>, supabase_inbucket_<id>, ...). An id
 * built here is cut the same way, so every container name built from it is the
 * one the CLI started.
 */
export const SUPABASE_MAX_PROJECT_ID_LENGTH = 40;

/**
 * "<prefix>-<name>", lowercased and at most 40 characters. A longer id keeps
 * its first characters and ends in a short hash of the whole id, so two long
 * names that share a start still get stacks of their own. It never ends in
 * "-" or "_".
 */
export function supabaseProjectId(prefix: string, name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+|[-_]+$/g, "") || "project";
  const full = `${prefix}-${slug}`;
  if (full.length <= SUPABASE_MAX_PROJECT_ID_LENGTH) return full;
  const hash = createHash("sha256").update(full).digest("hex").slice(0, 6);
  const head = full.slice(0, SUPABASE_MAX_PROJECT_ID_LENGTH - hash.length - 1).replace(/[-_]+$/, "");
  return `${head}-${hash}`;
}

/** A Compose-style name of its own for the copy ("praxis-verify-<name>"). */
export function verifyProjectId(name: string): string {
  return supabaseProjectId("praxis-verify", name);
}

/** Free loopback ports, each different. */
export async function freePorts(count: number): Promise<number[]> {
  const ports: number[] = [];
  while (ports.length < count) {
    const port = await new Promise<number>((resolve, reject) => {
      const server = createServer();
      server.unref();
      server.on("error", reject);
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        const value = typeof address === "object" && address ? address.port : 0;
        server.close(() => resolve(value));
      });
    });
    if (port > 0 && !ports.includes(port)) ports.push(port);
  }
  return ports;
}

const PORT_LINE = /^(\s*)([a-z_]*port)(\s*=\s*)(\d+)(.*)$/;

/** How many `*port = n` settings config.toml has (each gets a free port). */
export function portSettings(toml: string): number {
  return toml.split("\n").filter((line) => PORT_LINE.test(line)).length;
}

/**
 * config.toml for the copy: its own project_id, and the given ports in the
 * order the `*port = n` settings appear. Returns the API and database ports.
 */
export function rewriteConfigToml(toml: string, projectId: string, ports: readonly number[]): { text: string; api?: number; db?: number; ports: Record<string, number> } {
  let section = "";
  let next = 0;
  let api: number | undefined;
  let db: number | undefined;
  const assigned: Record<string, number> = {};
  const lines = toml.split("\n").map((line) => {
    const header = /^\s*\[([^\]]+)\]\s*(?:#.*)?$/.exec(line);
    if (header) {
      section = header[1].trim();
      return line;
    }
    if (section === "" && /^\s*project_id\s*=/.test(line)) return `project_id = "${projectId}"`;
    const match = PORT_LINE.exec(line);
    if (!match) return line;
    const port = ports[next++];
    if (port === undefined) return line;
    if (section === "api" && match[2] === "port") api = port;
    if (section === "db" && match[2] === "port") db = port;
    assigned[`${section}.${match[2]}`] = port;
    return `${match[1]}${match[2]}${match[3]}${port}${match[5]}`;
  });
  return { text: lines.join("\n"), api, db, ports: assigned };
}

/** Names .env.example declares; secret-like ones it leaves empty get a throwaway value. */
export function functionEnv(project: VerifyProject): Record<string, string> {
  const example = readDotenv(path.join(project.root, SUPABASE_FOLDER, ".env.example"));
  const env: Record<string, string> = {};
  for (const [name, value] of example) {
    if (value !== "") env[name] = value;
    else if (/(?:SECRET|_KEY|TOKEN|PASSWORD|SALT)/.test(name)) env[name] = throwawaySecret();
    else env[name] = "";
  }
  return env;
}

/**
 * Copies supabase/ to a new temporary folder with its own project_id and free
 * ports, and writes the functions' env file beside it.
 */
export async function prepareWorkdir(context: VerifyContext): Promise<SupabaseStack> {
  const { project } = context;
  const source = path.join(project.root, SUPABASE_FOLDER);
  const workdir = mkdtempSync(path.join(os.tmpdir(), "praxis-verify-supabase-"));
  cpSync(source, path.join(workdir, SUPABASE_FOLDER), {
    recursive: true,
    filter: (file) => {
      const base = path.basename(file);
      // Never the CLI's link state or the person's own env files.
      return ![".temp", ".branches"].includes(base) && !/^\.env\..*\.local$/.test(base);
    },
  });
  const configFile = path.join(workdir, SUPABASE_FOLDER, "config.toml");
  const toml = readFileSync(configFile, "utf8");
  const projectId = verifyProjectId(context.env.PRAXIS_RUNTIME_LABEL ? `${context.env.PRAXIS_RUNTIME_LABEL}-${project.name}` : project.name);
  const rewritten = rewriteConfigToml(withoutUnreachableIssuers(toml, context.env), projectId, await freePorts(portSettings(toml)));
  writeFileSync(configFile, rewritten.text);
  const envFile = path.join(workdir, "functions.env");
  const env = { ...functionEnv(project), ...capabilityFunctionEnv(project.record?.capabilities ?? [], projectId) };
  const lines = Object.entries(env).map(([name, value]) => `${name}=${value}`);
  writeFileSync(envFile, `${lines.join("\n")}\n`, { mode: 0o600 });
  return {
    workdir,
    projectId,
    apiUrl: `http://127.0.0.1:${rewritten.api ?? 54321}`,
    dbPort: rewritten.db ?? 54322,
    ports: rewritten.ports,
    envFile,
  };
}

export function removeWorkdir(stack: Pick<SupabaseStack, "workdir">): void {
  rmSync(stack.workdir, { recursive: true, force: true });
}

/** The keys in `supabase status -o json`. */
export function parseStatus(output: string): SupabaseKeys | undefined {
  const start = output.indexOf("{");
  const end = output.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  try {
    const value = JSON.parse(output.slice(start, end + 1)) as Record<string, unknown>;
    const text = (key: string) => (typeof value[key] === "string" && value[key] ? (value[key] as string) : undefined);
    const anonKey = text("ANON_KEY");
    const serviceRoleKey = text("SERVICE_ROLE_KEY");
    if (!anonKey || !serviceRoleKey) return undefined;
    return { anonKey, serviceRoleKey, publishableKey: text("PUBLISHABLE_KEY"), secretKey: text("SECRET_KEY"), dbUrl: text("DB_URL") };
  } catch {
    return undefined;
  }
}

/** The Edge Function folders (each with an index.ts), sorted. */
export function functionNames(project: VerifyProject): string[] {
  const directory = path.join(project.root, SUPABASE_FOLDER, "functions");
  try {
    return readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_") && existsSync(path.join(directory, entry.name, "index.ts")))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

/** A path in the copy, as the project-relative path it came from. */
export function fromWorkdir(file: string, project: VerifyProject, workdir?: string): string {
  let relative = file.replace(/^file:\/\//, "");
  if (workdir && relative.startsWith(workdir)) relative = relative.slice(workdir.length).replace(/^[\\/]+/, "");
  else if (path.isAbsolute(relative)) relative = path.relative(project.root, relative);
  return relative.replace(/^\.\//, "").split(path.sep).join("/");
}

/**
 * pg_prove's report (supabase test db): one finding per failed assertion,
 * at its suite file, and one per suite that stopped early.
 */
export function pgTapFindings(output: string, project: VerifyProject, workdir: string): Finding[] {
  const findings: Finding[] = [];
  let file: string | null = null;
  for (const line of output.split(/\r?\n/)) {
    const suite = /^(\S+\.sql)\s+\.\./.exec(line.trim());
    if (suite) file = fromWorkdir(suite[1], project, workdir);
    const failed = /^#\s+Failed test (\d+)(?::\s+"(.*)")?/.exec(line.trim());
    if (failed) {
      findings.push({
        file,
        line: null,
        rule: "pgtap/failed",
        message: `Test ${failed[1]}${failed[2] ? ` (${failed[2]})` : ""} failed.`,
        fix: `Fix the migration or the policy the test checks (or the test in ${file ?? "supabase/tests"}), then run: supabase test db`,
      });
    }
    const error = /^(?:psql:)?(\S+\.sql):(\d+): ERROR:\s+(.+)$/.exec(line.trim());
    if (error) {
      findings.push({
        file: fromWorkdir(error[1], project, workdir),
        line: Number(error[2]),
        rule: "pgtap/error",
        message: `The suite stopped with an error: ${error[3]}`,
        fix: "Fix the SQL at that line (a missing table, function or role usually means a migration is missing), then run: supabase test db",
      });
    }
  }
  return findings;
}

/** `supabase db lint --output-format json`: one finding per issue. */
export function dbLintFindings(output: string): Finding[] {
  const findings: Finding[] = [];
  const start = output.indexOf("{");
  if (start < 0) return findings;
  let parsed: unknown;
  try {
    parsed = JSON.parse(output.slice(start, output.lastIndexOf("}") + 1));
  } catch {
    return findings;
  }
  const results = (parsed as { results?: unknown }).results;
  for (const result of Array.isArray(results) ? results : []) {
    const item = result as { function?: string; issues?: Array<{ level?: string; message?: string; sqlState?: string; statement?: { text?: string } }> };
    for (const issue of item.issues ?? []) {
      findings.push({
        file: null,
        line: null,
        rule: `supabase-db-lint/${issue.sqlState ?? issue.level ?? "issue"}`,
        message: `${item.function ?? "The schema"}: ${issue.message ?? "a lint issue"}.`,
        fix: "Fix it in a new migration (never edit an applied one), then run: supabase db lint --schema public,private",
      });
    }
  }
  return findings;
}

/** Deno's located diagnostics (fmt, lint, check, test), with project-relative paths. */
export function denoFindings(output: string, project: VerifyProject, kind: "fmt" | "lint" | "check" | "test", display: string): Finding[] {
  const findings: Finding[] = [];
  const lines = output.split(/\r?\n/);
  let pending: { rule: string; message: string } | undefined;
  for (const raw of lines) {
    const line = raw.trim();
    if (kind === "fmt") {
      const match = /^from (\S+?):?$/.exec(line);
      if (match) {
        const file = fromWorkdir(match[1], project);
        findings.push({ file, line: null, rule: "deno/fmt", message: "The file is not formatted.", fix: `deno fmt --config ${DENO_CONFIG} ${file}` });
      }
      continue;
    }
    if (kind === "lint") {
      const rule = /^(?:error|warning)\[([a-z0-9-]+)\]: (.+)$/.exec(line);
      if (rule) pending = { rule: `deno-lint/${rule[1]}`, message: rule[2] };
    } else if (kind === "check") {
      const error = /^(?:error: )?(TS\d+) \[ERROR\]: (.+)$/.exec(line);
      if (error) pending = { rule: `deno-check/${error[1]}`, message: error[2] };
    }
    const at = /^(?:-->|at)\s+(?:file:\/\/)?(\S+?):(\d+):\d+$/.exec(line);
    if (at && pending) {
      const file = fromWorkdir(at[1], project);
      findings.push({ file, line: Number(at[2]), rule: pending.rule, message: pending.message, fix: `Fix it at ${file}:${at[2]}, then run: ${display}` });
      pending = undefined;
    }
    if (kind === "test") {
      const failed = /^(.+?) => (?:file:\/\/)?(\S+?):(\d+):\d+$/.exec(line);
      if (failed) {
        const file = fromWorkdir(failed[2], project);
        findings.push({
          file,
          line: Number(failed[3]),
          rule: "deno-test/failed",
          message: `The test "${failed[1]}" failed.`,
          fix: `Fix the test at ${file}:${failed[3]}, or the handler it tests, then run: ${display}`,
        });
      }
    }
  }
  return findings;
}
