#!/usr/bin/env node

import * as p from "@clack/prompts";
import { runCli } from "./cli/run";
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

run.catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  if (isInteractiveTerminal() && !isLifecycleCommand(args[0])) p.log.error(message);
  else process.stderr.write(`Error: ${message}\n`);
  const exitCode = (error as { exitCode?: unknown } | undefined)?.exitCode;
  process.exitCode = typeof exitCode === "number" ? exitCode : 1;
});
