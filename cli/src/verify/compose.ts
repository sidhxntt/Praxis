import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { CommandSpec, VerifyContext } from "./types";

/**
 * Docker Compose for verify. Verify never runs the project's Compose file as
 * it is: it reads the resolved configuration (`docker compose config`) and
 * adds a small override file of its own, kept outside the project, that
 *
 * - publishes every port on a free loopback port instead of the fixed one,
 *   so a run never collides with what is already listening on 5432 or 4000,
 * - gives every volume the file names itself, and a folder mounted as
 *   PostgreSQL's data, a volume of the run's own, so the person's data is
 *   neither read nor deleted,
 * - gives each secret the API needs (a *_SECRET, *_SIGNING_KEY ... variable
 *   that .env.example leaves empty and the person's .env does not set) a
 *   random throwaway value, so a fresh project starts with no .env.
 *
 * The override holds only those generated values, never the person's own.
 * Each use gets its own Compose project name, so verify never touches a
 * stack the person is running.
 */

export const COMPOSE_FILES = ["docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"];

/** Variable names the server stacks treat as secrets (src/config/index.ts on Express). */
export const SECRET_NAME = /(?:_SECRET|_SECRET_KEY|_SIGNING_KEY|_PRIVATE_KEY)$/;

export interface ComposeService {
  image?: string;
  /** Set when Compose builds the service's image from the project (the API, its worker and scheduler). */
  build?: unknown;
  command?: string[] | string | null;
  environment?: Record<string, string | null>;
  ports?: Array<{ target?: number | string; published?: string | number; host_ip?: string } | string | number>;
  depends_on?: Record<string, unknown> | string[];
  container_name?: string;
  hostname?: string;
  network_mode?: string;
  networks?: Record<string, { aliases?: string[] } | null>;
  volumes?: Array<{ type?: string; source?: string; target?: string } | string>;
}

export interface ComposeConfig {
  /** The Compose project the configuration was resolved for. */
  name?: string;
  services?: Record<string, ComposeService>;
  /** Declared volumes; Compose names one "<project>_<key>" unless the file gives it a name or calls it external. */
  volumes?: Record<string, { name?: string; external?: boolean } | null>;
}

/** A Compose project verify started, with what it needs to reach and remove it. */
export interface ComposeRun {
  /** The project's Compose file. */
  file: string;
  /** Verify's override, in a temporary folder of its own. */
  override: string;
  /** The Compose project name. */
  name: string;
  config: ComposeConfig;
}

export function composeFile(context: VerifyContext): string | undefined {
  const { project } = context;
  for (const base of [project.backendDir, project.root]) {
    for (const name of COMPOSE_FILES) {
      const file = path.join(base, name);
      if (existsSync(file)) return file;
    }
  }
  return undefined;
}

/** A Compose project name of its own ("praxis-verify-<name>-<folder>[-suffix]"), so two projects of one name on a computer do not stop each other's stack. */
export function composeProjectName(context: VerifyContext, suffix = ""): string {
  const slug = context.project.name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+|[-_]+$/g, "") || "project";
  const folder = createHash("sha256").update(context.project.root).digest("hex").slice(0, 6);
  return `praxis-verify-${slug}-${folder}${suffix ? `-${suffix}` : ""}`;
}

/** `docker compose -f <file> [-f <override>] -p <name> <args>`, run beside the Compose file. */
export function composeCommand(context: VerifyContext, file: string, name: string, args: string[], override?: string): CommandSpec {
  const relative = path.relative(context.project.root, file) || file;
  const files = override ? ["-f", file, "-f", override] : ["-f", file];
  return {
    command: "docker",
    args: ["compose", ...files, "-p", name, ...args],
    cwd: path.dirname(file),
    display: `docker compose -f ${relative}${override ? " -f <verify override>" : ""} -p ${name} ${args.join(" ")}`,
  };
}

/** The command for a started run. */
export function runCommandFor(context: VerifyContext, run: ComposeRun, args: string[]): CommandSpec {
  return composeCommand(context, run.file, run.name, args, run.override);
}

/** The resolved configuration, read with `docker compose config --format json`. */
export async function readComposeConfig(
  context: VerifyContext,
  file: string,
  name: string,
): Promise<{ config?: ComposeConfig; error?: string; display: string }> {
  const spec = composeCommand(context, file, name, ["config", "--format", "json"]);
  const result = await context.run(spec, { timeoutMs: 2 * 60 * 1000 });
  if (result.code !== 0 || result.error || result.timedOut) {
    return { error: result.error ?? (result.timedOut ? "it did not finish in time" : result.output.trim()), display: spec.display };
  }
  try {
    // Compose may print warnings before the document.
    const start = result.output.indexOf("{");
    const config = JSON.parse(start > 0 ? result.output.slice(start) : result.output) as ComposeConfig;
    return { config, display: spec.display };
  } catch (error) {
    return { error: `its output is not JSON (${(error as Error).message})`, display: spec.display };
  }
}

/** KEY=value lines of a dotenv file; comments and blank lines left out. */
export function readDotenv(file: string): Map<string, string> {
  const values = new Map<string, string>();
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return values;
  }
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) values.set(match[1], dotenvValue(match[2]));
  }
  return values;
}

/**
 * A dotenv value as Node's process.loadEnvFile and Compose read it: quoted
 * text without its quotes (a comment may follow the closing quote, as in
 * .env.example's `JWT_SIGNING_KEY="" # required: …`), or unquoted text up to
 * a ` #` comment.
 */
export function dotenvValue(raw: string): string {
  const quoted = /^(["'])(.*?)\1(?:\s+#.*)?$/.exec(raw);
  if (quoted) return quoted[2];
  if (raw.startsWith("#")) return "";
  return raw.replace(/\s+#.*$/, "");
}

/** The target (container) port of each published port of a service. */
export function targetPorts(service: ComposeService | undefined): number[] {
  const ports: number[] = [];
  for (const port of service?.ports ?? []) {
    if (typeof port === "object") {
      const target = Number(port.target);
      if (Number.isInteger(target)) ports.push(target);
      continue;
    }
    // Short syntax: "8080", "127.0.0.1:4000:4000", "4000:4000/tcp".
    const match = /(\d+)(?:\/\w+)?$/.exec(String(port));
    if (match) ports.push(Number(match[1]));
  }
  return ports;
}

/**
 * The secrets the API service needs that nothing sets: secret-named keys
 * .env.example lists, that the resolved Compose configuration (which
 * includes the person's .env) leaves empty. The secret of an OAuth client
 * nobody named (OAUTH_GOOGLE_CLIENT_ID is empty) is not one: a provider the
 * project does not use has neither.
 */
export function missingSecrets(context: VerifyContext, config: ComposeConfig, service: string): string[] {
  const environment = config.services?.[service]?.environment ?? {};
  const example = readDotenv(path.join(context.project.backendDir, ".env.example"));
  return [...example.keys()]
    .filter((key) => SECRET_NAME.test(key))
    .filter((key) => !environment[key])
    .filter((key) => !key.endsWith("_CLIENT_SECRET") || environment[key.replace(/_SECRET$/, "_ID")] || !example.has(key.replace(/_SECRET$/, "_ID")))
    .sort();
}

const yamlString = (value: string) => JSON.stringify(value);

/** The volume that replaces a folder of the project mounted as PostgreSQL's data. */
const DATA_VOLUME = "praxis-verify-postgres-data";

/**
 * The data verify must not share with the person's own stack: volumes the
 * Compose file names itself or calls external, which every project that runs
 * the file uses (and `down --volumes` deletes), and a folder of the project
 * mounted as PostgreSQL's data. In the run they become volumes of its own.
 */
function sharedData(config: ComposeConfig): { volumes: string[]; mounts: Record<string, string[]> } {
  const volumes = config.name === undefined ? [] : Object.entries(config.volumes ?? {})
    .filter(([key, volume]) => volume?.external === true || (volume?.name !== undefined && volume.name !== `${config.name}_${key}`))
    .map(([key]) => key)
    .sort();
  const mounts: Record<string, string[]> = {};
  const postgres = postgresService(config);
  for (const volume of (postgres && config.services?.[postgres]?.volumes) || []) {
    if (typeof volume !== "object" || volume.type !== "bind" || !/^\/var\/lib\/postgresql(\/|$)/.test(volume.target ?? "")) continue;
    (mounts[postgres!] ??= []).push(volume.target!);
  }
  return { volumes, mounts };
}

/**
 * The override's text: every published port of every service on a free
 * loopback port (`!override` replaces the list instead of adding to it), and
 * a throwaway value for each missing secret of `service`.
 */
export function overrideYaml(
  config: ComposeConfig,
  secrets: Readonly<Record<string, Record<string, string>>> = {},
  /**
   * Per service: container ports to publish on a chosen host port instead of
   * a free one Docker picks, and a command that replaces the service's own.
   * A Kafka broker needs both: clients connect to the address it advertises.
   */
  fixed: Readonly<Record<string, { published?: Readonly<Record<number, number>>; command?: readonly string[] }>> = {},
): string {
  const lines = ["# Written by praxiflow verify for one run; removed when it ends.", "services:"];
  const names = Object.keys(config.services ?? {}).sort();
  const shared = sharedData(config);
  let any = false;
  for (const name of names) {
    const ports = targetPorts(config.services?.[name]);
    const values = secrets[name] ?? {};
    const extra = fixed[name] ?? {};
    const mounts = shared.mounts[name] ?? [];
    if (ports.length === 0 && Object.keys(values).length === 0 && !extra.command && mounts.length === 0) continue;
    any = true;
    lines.push(`  ${yamlString(name)}:`);
    if (ports.length > 0) {
      lines.push("    ports: !override");
      for (const port of ports) {
        lines.push(`      - target: ${port}`);
        const published = extra.published?.[port];
        if (published !== undefined) lines.push(`        published: "${published}"`);
        lines.push('        host_ip: "127.0.0.1"');
      }
    }
    if (extra.command) {
      lines.push("    command: !override");
      for (const part of extra.command) lines.push(`      - ${yamlString(part)}`);
    }
    if (mounts.length > 0) {
      // Compose merges mounts by target, so these replace the folder and leave any init script.
      lines.push("    volumes:");
      for (const target of mounts) lines.push("      - type: volume", `        source: ${yamlString(DATA_VOLUME)}`, `        target: ${yamlString(target)}`);
    }
    if (Object.keys(values).length > 0) {
      lines.push("    environment:");
      for (const key of Object.keys(values).sort()) lines.push(`      ${key}: ${yamlString(values[key])}`);
    }
  }
  if (!any) lines[1] = "services: {}";
  const own = Object.keys(shared.mounts).length > 0 ? [...shared.volumes, DATA_VOLUME] : shared.volumes;
  if (own.length > 0) {
    lines.push("volumes:");
    for (const key of own) lines.push(`  ${yamlString(key)}: !override`, `    name: ${yamlString(`${config.name ?? "praxis-verify"}_${key}`)}`);
  }
  return `${lines.join("\n")}\n`;
}

/** A random value long enough for any secret check (48 hexadecimal characters). */
export function throwawaySecret(): string {
  return randomBytes(24).toString("hex");
}

/** Writes the override to a new temporary folder; remove it with removeOverride. */
export function writeOverride(text: string): string {
  const directory = mkdtempSync(path.join(os.tmpdir(), "praxis-verify-"));
  const file = path.join(directory, "compose.override.yml");
  writeFileSync(file, text, { mode: 0o600 });
  return file;
}

export function removeOverride(file: string): void {
  rmSync(path.dirname(file), { recursive: true, force: true });
}

/** "127.0.0.1:8080", "0.0.0.0:8080" or "[::]:8080" -> 8080. */
export function publishedPort(output: string): number | undefined {
  const match = /:(\d+)\s*$/m.exec(output.trim().split(/\r?\n/)[0] ?? "");
  // Compose prints ":0" for a port the service does not publish.
  return match && Number(match[1]) > 0 ? Number(match[1]) : undefined;
}

/** The host port Docker published for a service's container port, or undefined. */
export async function hostPort(context: VerifyContext, run: ComposeRun, service: string, port: number): Promise<number | undefined> {
  const result = await context.run(runCommandFor(context, run, ["port", service, String(port)]));
  return result.code === 0 ? publishedPort(result.output) : undefined;
}

/** The PostgreSQL service of a Compose configuration: one named postgres, or one running a postgres image. */
export function postgresService(config: ComposeConfig): string | undefined {
  const services = config.services ?? {};
  if (services.postgres) return "postgres";
  return Object.keys(services).sort().find((name) => /(^|\/)postgres(:|@|$)/.test(services[name].image ?? ""));
}

/** A connection string to a Compose PostgreSQL service from the host, through its published port. */
export function postgresUrl(service: ComposeService, port: number): string {
  const environment = service.environment ?? {};
  const user = environment.POSTGRES_USER || "postgres";
  const password = environment.POSTGRES_PASSWORD ?? "";
  const database = environment.POSTGRES_DB || user;
  const credentials = password ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}` : encodeURIComponent(user);
  return `postgresql://${credentials}@127.0.0.1:${port}/${encodeURIComponent(database)}`;
}
