import { CreateCommand, parseCommand } from "./command";
import { formatHelp, formatNonInteractiveUsage } from "./help";
import { isInteractiveTerminal, UsageError } from "./terminal";
import { praxisVersion } from "../config/record";

export interface RunContext {
  /** Whether prompts, the splash and ANSI output may be used. */
  interactive: boolean;
}

export interface CliDependencies {
  create: (command: CreateCommand, context: RunContext) => Promise<void>;
  write?: (message: string) => void;
  /** Defaults to detecting a terminal on stdin and stdout. */
  interactive?: boolean;
  version?: () => string;
}

export async function runCli(args: string[], dependencies: CliDependencies): Promise<void> {
  const command = parseCommand(args);
  const write = dependencies.write ?? console.log;
  if (command.kind === "help") {
    write(formatHelp());
    return;
  }
  if (command.kind === "version") {
    write((dependencies.version ?? praxisVersion)());
    return;
  }

  const interactive = dependencies.interactive ?? isInteractiveTerminal();
  if (!interactive) {
    if (command.mode === "custom") {
      throw new UsageError(formatNonInteractiveUsage());
    }
    if (command.mode === "quick" && !command.projectName) {
      throw new UsageError(
        `--quick needs a project name when no terminal is attached, for example: praxiflow my-app --quick\n\n${formatNonInteractiveUsage()}`,
      );
    }
  }

  await dependencies.create(command, { interactive });
}
