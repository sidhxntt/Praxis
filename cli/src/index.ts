#!/usr/bin/env node

import * as p from "@clack/prompts";
import { runCli } from "./cli/run";
import { isInteractiveTerminal } from "./cli/terminal";
import { runCreate } from "./workflow/runCreate";

runCli(process.argv.slice(2), { create: runCreate }).catch(
  (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (isInteractiveTerminal()) p.log.error(message);
    else process.stderr.write(`Error: ${message}\n`);
    const exitCode = (error as { exitCode?: unknown } | undefined)?.exitCode;
    process.exitCode = typeof exitCode === "number" ? exitCode : 1;
  },
);
