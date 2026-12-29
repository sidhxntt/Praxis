#!/usr/bin/env node

import * as p from "@clack/prompts";
import { runCli } from "./cli/run";
import { ReportedError } from "./cli/output";
import { EXIT_CODES, exitCodeFor } from "./cli/exitCodes";
import { formatErrorForPeople } from "./cli/errorHints";
import { isInteractiveTerminal } from "./cli/terminal";
import { commandFirst, isLifecycleCommand, runLifecycleCommand } from "./lifecycle/cli";
import { findProjectRoot } from "./lifecycle/project";
import { runCreate } from "./workflow/runCreate";
import { terminalBanner } from "./ui/banner";
import { praxisVersion } from "./config/record";

/** The banner above praxiflow --help at a terminal (never in a pipe, CI or with NO_COLOR). */
function helpBanner(): string | undefined {
  return terminalBanner(praxisVersion(), "praxiflow propose \"<what you are building>\" suggests a configuration.")?.join("\n");
}

const args = commandFirst(process.argv.slice(2));

// Inside a project, praxiflow alone shows the status view (spec 11.1);
// elsewhere it starts the builder. praxiflow create still creates anywhere.
const command = args.length === 0 && findProjectRoot(process.cwd()) ? "status" : args[0];

// add, doctor, diff, client, sync, explain and status work on an existing
// project and print plain text (or JSON), so they run before the create
// builder's prompts and splash.
const run: Promise<void> = isLifecycleCommand(command)
  ? runLifecycleCommand(command, args.slice(1), {
    write: (text) => process.stdout.write(`${text}\n`),
  }).then((code) => {
    process.exitCode = code;
  })
  : runCli(args, { create: runCreate, banner: helpBanner });

// The prompt library can leave a terminal stdin in raw mode and referenced
// after the last question, which keeps the process alive on some terminals
// (seen on Linux). Release it once the command has finished. Only a terminal:
// the MCP server reads piped stdin and must keep it.
function releaseTerminalInput(): void {
  const input = process.stdin;
  if (!input.isTTY) return;
  input.setRawMode?.(false);
  input.pause();
  input.unref?.();
}
run.then(releaseTerminalInput, releaseTerminalInput);

run.catch((error: unknown) => {
  // Exit codes follow spec 11.5: 2 usage, 3 environment, 4 composition, 5 post-generation, 130 interrupted.
  process.exitCode = exitCodeFor(error);
  // Already printed as JSON (--json).
  if (error instanceof ReportedError) return;
  const message = error instanceof Error ? error.message : String(error);
  // A cancelled prompt has already said so; exit like an interrupted command.
  if (message === "Operation cancelled") {
    // Exit now: a prompt library can leave stdin referenced after a cancel,
    // which keeps the process alive on some terminals (seen on Linux).
    process.exit(EXIT_CODES.interrupted);
  }
  const text = formatErrorForPeople(error, args);
  if (isInteractiveTerminal() && !isLifecycleCommand(command)) p.log.error(text);
  else process.stderr.write(`Error: ${text}\n`);
});
