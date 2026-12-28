import { commandSuggestion, CreateCommand, parseCommand, wantsJson } from "./command";
import { formatCommandHelp, formatHelp, formatNonInteractiveUsage } from "./help";
import { isInteractiveTerminal, UsageError } from "./terminal";
import { praxisVersion } from "../config/record";
import { errorDocument, ReportedError, writeJson } from "./output";
import { exitCodeFor } from "./exitCodes";
import { formatConfigSchema } from "./jsonSchema";
import { COMMAND_SCHEMA_OUTPUTS, CommandSchemaOutput, formatCommandSchema } from "./outputSchemas";
import { optionsCatalog, QUESTIONS, RULES } from "./catalog";
import { proposeConfig } from "./propose";
import { validateConfig } from "../config/schema";
import { configToCommand, wrapCommand } from "../workflow/summary";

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
  /** Starts the MCP server; loaded on demand so other commands stay light. */
  mcp?: () => Promise<void>;
  /** Where one-line notices go (deprecated flags); stderr by default, so --json output stays clean. */
  warn?: (message: string) => void;
  /** The banner above the general --help, for a person at a terminal; none by default. */
  banner?: () => string | undefined;
}

export async function runCli(args: string[], dependencies: CliDependencies): Promise<void> {
  const write = dependencies.write ?? console.log;
  const json = wantsJson(args);
  try {
    await dispatch(args, dependencies, write);
  } catch (error) {
    if (!json || error instanceof ReportedError) throw error;
    // With --json every failure, including a bad flag, is one JSON document.
    writeJson(errorDocument(error), write);
    throw new ReportedError(exitCodeFor(error));
  }
}

async function dispatch(
  args: string[],
  dependencies: CliDependencies,
  write: (message: string) => void,
): Promise<void> {
  const command = parseCommand(args);
  switch (command.kind) {
    case "help":
      if (command.topic) write(formatCommandHelp(command.topic));
      else {
        const banner = dependencies.banner?.();
        write(banner ? `${banner}\n${formatHelp()}` : formatHelp());
      }
      return;
    case "version":
      write((dependencies.version ?? praxisVersion)());
      return;
    case "schema":
      if (command.output === "verify") write((await import("../verify/schema")).formatVerifySchema().trimEnd());
      else if ((COMMAND_SCHEMA_OUTPUTS as readonly string[]).includes(command.output ?? "")) {
        write(formatCommandSchema(command.output as CommandSchemaOutput).trimEnd());
      }
      else if (command.output?.startsWith("add-")) {
        const { formatGeneratorSchema } = await import("../generators/schema");
        write(formatGeneratorSchema(command.output as Parameters<typeof formatGeneratorSchema>[0]).trimEnd());
      } else if (command.output) {
        const { formatFoundationSchema } = await import("../lifecycle/schemas");
        write(formatFoundationSchema(command.output as Parameters<typeof formatFoundationSchema>[0]).trimEnd());
      } else write(formatConfigSchema().trimEnd());
      return;
    case "verify": {
      const { runVerifyCommand } = await import("../verify/command");
      const code = await runVerifyCommand(command, { write, praxisVersion: (dependencies.version ?? praxisVersion)() });
      // The report is printed; the entry point only sets the exit code (1: problems found).
      if (code !== 0) throw new ReportedError(code);
      return;
    }
    case "completion": {
      const { completionScript, formatCompletionHelp } = await import("./completion");
      write(command.help || !command.shell ? formatCompletionHelp() : completionScript(command.shell).trimEnd());
      return;
    }
    case "options":
      if (command.json) writeJson(optionsCatalog(), write);
      else write(formatOptionsText());
      return;
    case "propose": {
      const proposal = proposeConfig(command.description, { name: command.name });
      if (command.json) {
        writeJson({ ok: true, ...proposal }, write);
      } else {
        write(
          [
            proposal.summary,
            "",
            "Why each choice:",
            ...proposal.explanations.map((item) => `  ${item.field} = ${JSON.stringify(item.value)}: ${item.why}`),
            ...(proposal.notes.length ? ["", "Notes:", ...proposal.notes.map((note) => `  - ${note}`)] : []),
            "",
            "Create it:",
            ...wrapCommand(configToCommand(validateConfig(proposal.config)), 78).map((line) => `  ${line}`),
            "",
            // Not praxis.config.json: a folder holding that file is a project,
            // and create refuses to nest another one inside it.
            `Or save this configuration as ${proposal.config.name}.praxis.json, then run npx praxiflow --config ${proposal.config.name}.praxis.json:`,
            JSON.stringify(proposal.config, null, 2),
          ].join("\n"),
        );
      }
      return;
    }
    case "mcp": {
      const start = dependencies.mcp ?? (async () => (await import("../mcp/server")).startMcpServer());
      await start();
      return;
    }
    case "create":
      break;
  }

  const interactive = command.json ? false : dependencies.interactive ?? isInteractiveTerminal();
  if (!interactive) {
    if (command.mode === "custom") {
      const typo = commandSuggestion(command.projectName);
      const lead = typo ? `"${command.projectName}" is not a command. Did you mean "praxiflow ${typo}"?\n\n` : "";
      throw new UsageError(`${lead}${formatNonInteractiveUsage()}`);
    }
    if ((command.mode === "quick" || command.mode === "flags") && !command.projectName) {
      const how = command.mode === "quick" ? "--quick" : "Answer flags";
      throw new UsageError(
        `${how} needs a project name when no terminal is attached${command.json ? " or with --json" : ""}, for example: praxiflow my-app ${command.mode === "quick" ? "--quick" : "--type frontend"}\n\n${formatNonInteractiveUsage()}`,
      );
    }
  }

  const warn = dependencies.warn ?? ((message: string) => process.stderr.write(`${message}\n`));
  for (const notice of command.notices ?? []) warn(`praxiflow: ${notice}`);
  await dependencies.create(command, { interactive });
}

function formatOptionsText(): string {
  const lines: string[] = ["Every builder question, the flag that answers it, and its values.", ""];
  for (const question of QUESTIONS) {
    lines.push(`${question.question}  ${question.flag} <value${question.multiple ? ",..." : ""}>${question.deprecated ? ` (deprecated: ${question.deprecated})` : ""}`);
    const architectures = question.architectures ? ` (${question.architectures.join(", ")} backends)` : "";
    lines.push(`  applies to: ${question.appliesTo.join(", ")}${architectures}; default: ${question.defaultDescription}`);
    for (const value of question.values) {
      const note = value.deprecated ? ` Deprecated: ${value.deprecated}.` : "";
      lines.push(`  ${value.value.padEnd(22)}${value.description}${note}`);
    }
    lines.push("");
  }
  lines.push("Rules:", ...RULES.map((rule) => `  - ${rule}`));
  return lines.join("\n");
}
