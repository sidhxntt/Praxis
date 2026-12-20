#!/usr/bin/env node

import * as p from "@clack/prompts";
import { runCli } from "./cli/run";
import { ReportedError } from "./cli/output";
import { isInteractiveTerminal } from "./cli/terminal";
import { runCreate } from "./workflow/runCreate";

runCli(process.argv.slice(2), { create: runCreate }).catch(
  (error: unknown) => {
    const exitCode = (error as { exitCode?: unknown } | undefined)?.exitCode;
    process.exitCode = typeof exitCode === "number" ? exitCode : 1;
    // Already printed as JSON (--json).
    if (error instanceof ReportedError) return;
    const message = error instanceof Error ? error.message : String(error);
    // A cancelled prompt has already said so; exit like an interrupted command.
    if (message === "Operation cancelled") {
      process.exitCode = 130;
      return;
    }
    if (isInteractiveTerminal()) p.log.error(message);
    else process.stderr.write(`Error: ${message}\n`);
  },
);
