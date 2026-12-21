#!/usr/bin/env node

import * as p from "@clack/prompts";
import { runCli } from "./cli/run";
import { ReportedError } from "./cli/output";
import { formatErrorForPeople } from "./cli/errorHints";
import { isInteractiveTerminal } from "./cli/terminal";
import { isLifecycleCommand, runLifecycleCommand } from "./lifecycle/cli";
import { runCreate } from "./workflow/runCreate";

const args = process.argv.slice(2);

// add, doctor, diff and client work on an existing project and print plain
// text (or JSON), so they run before the create builder's prompts and splash.
const run: Promise<void> = isLifecycleCommand(args[0])
  ? runLifecycleCommand(args[0], args.slice(1), {
    write: (text) => process.stdout.write(`${text}\n`),
  }).then((code) => {
    process.exitCode = code;
  })
  : runCli(args, { create: runCreate });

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
  const exitCode = (error as { exitCode?: unknown } | undefined)?.exitCode;
  process.exitCode = typeof exitCode === "number" ? exitCode : 1;
  // Already printed as JSON (--json).
  if (error instanceof ReportedError) return;
  const message = error instanceof Error ? error.message : String(error);
  // A cancelled prompt has already said so; exit like an interrupted command.
  if (message === "Operation cancelled") {
    // Exit now: a prompt library can leave stdin referenced after a cancel,
    // which keeps the process alive on some terminals (seen on Linux).
    process.exit(130);
  }
  const text = formatErrorForPeople(error, args);
  if (isInteractiveTerminal() && !isLifecycleCommand(args[0])) p.log.error(text);
  else process.stderr.write(`Error: ${text}\n`);
});
