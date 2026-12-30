import type { Finding } from "../../../verify/types";
import type { Sandbox } from "../../sandbox";
import { ANSWERS_FILE, finding } from "../../stack";

/*
 * The database the migrations make, as pg_dump writes it: tables, columns,
 * constraints, indexes, functions, triggers, policies and grants. Stage 1
 * records it, and the later stages compare: a live database is what the old
 * migrations made of it, and only Praxis's own migration may add to it.
 */

/** "TABLE public.orders" to the statements that make it. */
export type Schema = Record<string, string>;

/** Praxis's migration: internal/platform/idempotency and cmd/seed use these. */
const PRAXIS_TABLES = /\b(idempotency_keys|service_metadata)(_\w+)?\b/;

/**
 * Reads the schema with the pg_dump of the database's own image, so its
 * version fits. The sandbox gives an address and no name, so the container is
 * found by the port it publishes.
 */
export async function readSchema(sandbox: Pick<Sandbox, "run">, address: string): Promise<{ schema: Schema } | { findings: Finding[] }> {
  const { port, pathname } = new URL(address);
  const docker = (...args: string[]) => sandbox.run(["docker", ...args], process.env as Record<string, string>, 120_000);
  const listed = (await docker("ps", "--filter", "name=praxis-adopt-", "--format", "{{.ID}} {{.Ports}}")).output.split("\n");
  const container = listed.find((line) => line.includes(`:${port}->`))?.split(" ")[0];
  const dump = container ? await docker("exec", container, "pg_dump", "--host", "127.0.0.1", "--username", "app", "--schema-only", "--no-owner", pathname.slice(1)) : undefined;
  if (dump?.code !== 0) return { findings: [finding("schema", `The schema of the database could not be read: ${dump?.output.trim().split("\n").pop() ?? "its container was not found"}`, "Run the command again. When it stays, use a PostgreSQL image that has pg_dump under app.postgresImage.")] };
  return { schema: parseSchema(dump.output) };
}

/** pg_dump writes "-- Name: orders; Type: TABLE; Schema: public; Owner: -" before each part. */
export function parseSchema(dump: string): Schema {
  const schema: Schema = {};
  let name: string | undefined;
  for (const part of dump.split(/^--\n(?=-- Name: )/m).slice(1)) {
    const header = /^-- Name: (.*); Type: ([^;]+); Schema: ([^;]+)(?:;.*)?\n--\n/.exec(part);
    if (!header) continue;
    name = `${header[2]} ${header[3] === "-" ? "" : `${header[3]}.`}${header[1]}`;
    const text = part.slice(header[0].length).split("\n").filter((line) => line.trim() && !/^(--|SET |SELECT pg_catalog\.set_config|\\(un)?restrict)/.test(line)).join("\n");
    schema[name] = schema[name] ? `${schema[name]}\n${text}` : text;
  }
  return Object.fromEntries(Object.entries(schema).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** What two runs of the old code agree on: an application may make tables of its own as it runs. */
export const steady = (first: Schema, second: Schema): Schema => Object.fromEntries(Object.entries(first).filter(([name, text]) => second[name] === text));

export function compareSchema(before: Schema, now: Schema): Finding[] {
  const changes: string[] = [];
  const lines = (text: string) => text.split("\n").map((line) => line.trim().replace(/,$/, ""));
  for (const [name, text] of Object.entries(before)) {
    if (now[name] === undefined) changes.push(`- ${name} is gone`);
    else if (now[name] !== text) {
      const [old, current] = [lines(text), lines(now[name])];
      const gone = old.filter((line) => !current.includes(line));
      const added = current.filter((line) => !old.includes(line));
      changes.push(`- ${name} changed${gone.length ? `, was: ${gone.join("; ")}` : ""}${added.length ? `, is: ${added.join("; ")}` : ""}${gone.length + added.length ? "" : ", in its order"}`);
    }
  }
  for (const name of Object.keys(now)) if (!(name in before) && !PRAXIS_TABLES.test(name)) changes.push(`- ${name} is new`);
  if (changes.length === 0) return [];
  const table = Object.keys(now).some((name) => /^TABLE \S*schema_versions$/.test(name) && !(name in before));
  return [finding(
    "schema-changed",
    `The migrations make another database than the old code's (${ANSWERS_FILE}):\n${changes.slice(0, 20).join("\n")}${changes.length > 20 ? `\nand ${changes.length - 20} more` : ""}`,
    `${table ? "schema_versions is Praxis's own migrator: use the project's tool, as internal/platform/database/migrate.go of the reference folder does. " : ""}Put the schema back as it was. An adoption adds one migration, Praxis's own, and changes no table, index, constraint, function, policy or grant.`,
  )];
}
