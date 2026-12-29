import { UsageError } from "../cli/terminal";
import { nearestValue } from "../config/suggest";

/**
 * How `praxiflow verify` is called. Kept apart from the runner so the
 * command parser, help and shell completion read it without loading the
 * steps.
 */

export interface VerifyCommand {
  kind: "verify";
  fast: boolean;
  json: boolean;
  /** --project: the project folder; default the current folder or the nearest one above it. */
  project?: string;
  help: boolean;
}

export interface FlagSpec {
  /** Value placeholder; flags without one are switches. */
  value?: string;
  description: string;
}

export const VERIFY_USAGE = "praxiflow verify [--fast] [--json] [--project <dir>]";

export const VERIFY_SUMMARY =
  "Check the project the way its CI does, in one command an agent can run after every change. Static: dependencies, the architecture record, format, lint, type check, architecture check, the OpenAPI contract and its test, praxiflow doctor and doctor --architecture. Tests: unit, then integration against a PostgreSQL verify starts for the run (set PRAXIS_VERIFY_DATABASE_URL to use your own; in CI, CI=true and DATABASE_URL). The DATABASE_URL of your shell or .env file is never used. Runtime (left out by --fast): docker compose up --wait on free ports, migrations and seed data, the health endpoints and the capability probes, then tear down. In a full-stack project the frontend's own lint, type check and tests are steps too, with --fast as well. On Supabase: deno fmt, lint, check and test; a copy of supabase/ started on free ports (supabase start) for pgTAP, db lint and the generated-types check; then the Edge Functions served and called, the rate-limit and idempotency probes, and the stack stopped. Verify itself writes nothing in the project, and removes the containers, volumes and images it creates. Each finding names the file, line and rule, and says how to fix it. Exits 0 when every step passed, 1 when a step found problems, 2 on a usage error, 3 when a tool a step needs (docker, pdm, go, deno, supabase, npx convex) is missing or Docker is not running.";

export const VERIFY_FLAGS: Readonly<Record<string, FlagSpec>> = {
  "--fast": { description: "Leave out the runtime phase (Docker Compose, health endpoints); static checks and tests still run, the frontend's included" },
  "--json": { description: "Print one JSON document, { ok, steps } (see praxiflow schema --output verify)" },
  "--project": { value: "dir", description: "The project folder (default: the current folder or the nearest one above it with praxis.config.json)" },
};

export function formatVerifyHelp(): string {
  // Two-column options, the description wrapped to fit 80 columns.
  const flags = Object.entries(VERIFY_FLAGS).map(([name, flag]) =>
    `  ${`${name}${flag.value ? ` <${flag.value}>` : ""}`.padEnd(24)}${wrap(flag.description, 54).split("\n").join(`\n${" ".repeat(26)}`)}`);
  return [
    "Examples:",
    "  praxiflow verify                # everything, as CI runs it",
    "  praxiflow verify --fast         # static checks and tests only",
    "  praxiflow verify --fast --json  # one JSON document for an agent",
    "",
    "Usage:",
    `  ${VERIFY_USAGE}`,
    "",
    wrap(VERIFY_SUMMARY, 78),
    "",
    "Options:",
    ...flags,
    `  ${"-h, --help".padEnd(24)}Show this help`,
  ].join("\n");
}

function wrap(text: string, width: number): string {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.join("\n");
}

/** Parses the arguments after `verify`. Mistakes are UsageErrors (exit code 2). */
export function parseVerifyArgs(args: readonly string[]): VerifyCommand {
  const command: VerifyCommand = { kind: "verify", fast: false, json: false, help: false };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "-h" || argument === "--help") {
      command.help = true;
      continue;
    }
    if (!argument.startsWith("-") || argument === "-") {
      throw new UsageError(`praxiflow verify takes no arguments; pass the project folder with --project ${argument}.`);
    }
    const equals = argument.indexOf("=");
    const name = equals > 0 ? argument.slice(0, equals) : argument;
    const flag = VERIFY_FLAGS[name];
    if (!flag) {
      const nearest = name.startsWith("--") ? nearestValue(name, Object.keys(VERIFY_FLAGS)) : undefined;
      throw new UsageError(
        `Unknown option "${name}" for praxiflow verify.${nearest ? ` Did you mean "${nearest}"?` : ""} Run "praxiflow verify --help".`,
      );
    }
    if (!flag.value) {
      if (equals > 0) throw new UsageError(`${name} does not take a value`);
      if (name === "--fast") command.fast = true;
      if (name === "--json") command.json = true;
      continue;
    }
    const value = equals > 0 ? argument.slice(equals + 1) : args[index + 1];
    if (equals < 0) {
      if (value === undefined || value.startsWith("-")) throw new UsageError(`${name} requires a folder path`);
      index += 1;
    }
    if (!value) throw new UsageError(`${name} requires a folder path`);
    command.project = value;
  }
  return command;
}
