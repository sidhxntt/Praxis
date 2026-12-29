import { FEATURES, FEATURE_STACKS, QUESTIONS } from "./catalog";
import {
  COMMAND_NAMES,
  COMMAND_SUMMARIES,
  CommandName,
  COMPLETION_SHELLS,
  CompletionShell,
  FEATURE_FLAGS,
  ADOPT_FLAGS,
  OPTIONS,
  SCHEMA_OUTPUTS,
  SUBCOMMAND_FLAGS,
  TEMPLATES_FLAGS,
} from "./command";
import { cloudProviders } from "../config/pro";
import { LIFECYCLE_COMMANDS, SPECS } from "../lifecycle/cli";
import { VERIFY_FLAGS } from "../verify/cliSpec";

/**
 * `praxiflow completion bash|zsh|fish`. The scripts are generated from the
 * same definitions the parsers use (OPTIONS and the answer questions for
 * create, the lifecycle SPECS, VERIFY_FLAGS, SUBCOMMAND_FLAGS), so a new
 * command or flag is completed without touching this file.
 */

export type ValueKind = "file" | "dir" | "word";

export interface CompletionFlag {
  /** Every spelling: "--package-manager", "--pm"; "-h", "--help". */
  names: readonly string[];
  description: string;
  /** Absent for a switch. */
  value?: { kind: ValueKind; values?: readonly string[] };
}

export interface CompletionCommand {
  name: CommandName;
  description: string;
  flags: readonly CompletionFlag[];
  /** What the command's arguments are. */
  positional?: { kind: ValueKind; values?: readonly string[] };
}

export interface CompletionModel {
  commands: readonly CompletionCommand[];
  /** The flags of the create form (`praxiflow [name] [flags]`), also used before any command. */
  createFlags: readonly CompletionFlag[];
}

const HELP_FLAG: CompletionFlag = { names: ["-h", "--help"], description: "Show help" };

function valueKind(placeholder: string): ValueKind {
  if (placeholder === "file") return "file";
  if (placeholder === "dir") return "dir";
  return "word";
}

/** The values an answer flag takes, from the builder question it answers. */
function answerValues(names: readonly string[]): readonly string[] | undefined {
  const question = QUESTIONS.find((item) => names.includes(item.flag));
  return question?.values.map((value) => value.value);
}

const createFlags: CompletionFlag[] = OPTIONS.map((option) => ({
  names: option.names,
  description: option.description,
  ...(option.value
    ? { value: { kind: valueKind(option.value), ...(answerValues(option.names) ? { values: answerValues(option.names) } : {}) } }
    : {}),
}));

function createFlag(name: string): CompletionFlag {
  if (name === "--output") {
    return {
      names: ["--output"],
      description: `Which JSON Schema to print: ${SCHEMA_OUTPUTS.join(", ")}`,
      value: { kind: "word", values: SCHEMA_OUTPUTS },
    };
  }
  const flag = createFlags.find((item) => item.names.includes(name));
  if (!flag) throw new Error(`completion: no definition for ${name}`);
  return flag;
}

const VALUES_BY_PLACEHOLDER: Readonly<Record<string, readonly string[]>> = {
  cloud: cloudProviders,
};

function lifecycleCommand(name: (typeof LIFECYCLE_COMMANDS)[number]): CompletionCommand {
  const spec = SPECS[name];
  const flags: CompletionFlag[] = Object.entries(spec.flags).map(([flag, definition]) => ({
    names: [flag],
    description: definition.description,
    ...(definition.value
      ? {
        value: {
          kind: valueKind(definition.value),
          ...(VALUES_BY_PLACEHOLDER[definition.value] ? { values: VALUES_BY_PLACEHOLDER[definition.value] } : {}),
        },
      }
      : {}),
  }));
  // doctor and diff take the project folder; client an OpenAPI file; explain a path; add a module id.
  const positional = spec.usage.includes("[dir]")
    ? { kind: "dir" as const }
    : spec.usage.includes("<openapi") || spec.usage.includes("<path>") ? { kind: "file" as const } : undefined;
  return {
    name,
    description: COMMAND_SUMMARIES[name],
    flags: [...flags, HELP_FLAG],
    ...(positional ? { positional } : {}),
  };
}

export function completionModel(): CompletionModel {
  const commands = COMMAND_NAMES.map((name): CompletionCommand => {
    const description = COMMAND_SUMMARIES[name];
    if ((LIFECYCLE_COMMANDS as readonly string[]).includes(name)) {
      return lifecycleCommand(name as (typeof LIFECYCLE_COMMANDS)[number]);
    }
    switch (name) {
      case "create":
        return { name, description, flags: createFlags };
      case "help":
        return { name, description, flags: [] };
      case "templates":
        return {
          name,
          description,
          flags: [
            ...Object.entries(TEMPLATES_FLAGS).map(([flag, definition]): CompletionFlag => ({
              names: [flag],
              description: definition.description,
              // The same values as the create flag of that name.
              ...(definition.value
                ? { value: createFlags.find((item) => item.names.includes(flag))?.value ?? { kind: valueKind(definition.value) } }
                : {}),
            })),
            HELP_FLAG,
          ],
        };
      case "feature":
        return {
          name,
          description,
          flags: [
            ...Object.entries(FEATURE_FLAGS).map(([flag, definition]): CompletionFlag => ({
              names: [flag],
              description: definition.description,
              ...(definition.value ? { value: createFlags.find((item) => item.names.includes(flag))?.value ?? { kind: valueKind(definition.value) } } : {}),
            })),
            HELP_FLAG,
          ],
          positional: { kind: "word", values: FEATURES },
        };
      case "verify":
      case "adopt":
        return {
          name,
          description,
          flags: [
            ...Object.entries(name === "verify" ? VERIFY_FLAGS : ADOPT_FLAGS).map(([flag, definition]): CompletionFlag => ({
              names: [flag],
              description: definition.description,
              ...(definition.value ? { value: { kind: valueKind(definition.value) } } : {}),
            })),
            HELP_FLAG,
          ],
        };
      case "completion":
        return { name, description, flags: [HELP_FLAG], positional: { kind: "word", values: COMPLETION_SHELLS } };
      default:
        return { name, description, flags: [...SUBCOMMAND_FLAGS[name as keyof typeof SUBCOMMAND_FLAGS].map(createFlag), HELP_FLAG] };
    }
  });
  return { commands, createFlags };
}

/** Every flag that takes a value, with how its value is completed. Same name, same kind across commands. */
function valuedFlags(model: CompletionModel): Map<string, NonNullable<CompletionFlag["value"]>> {
  const flags = new Map<string, NonNullable<CompletionFlag["value"]>>();
  for (const flag of [...model.createFlags, ...model.commands.flatMap((command) => command.flags)]) {
    if (!flag.value) continue;
    for (const name of flag.names) if (!flags.has(name)) flags.set(name, flag.value);
  }
  return flags;
}

const allNames = (flags: readonly CompletionFlag[]) => flags.flatMap((flag) => flag.names);

/* ------------------------------------------------------------------ bash */

function bashValues(value: NonNullable<CompletionFlag["value"]>): string {
  if (value.kind === "file") return `COMPREPLY=( $(compgen -f -- "$cur") )`;
  if (value.kind === "dir") return `COMPREPLY=( $(compgen -d -- "$cur") )`;
  if (value.values) return `COMPREPLY=( $(compgen -W "${value.values.join(" ")}" -- "$cur") )`;
  return "COMPREPLY=()";
}

export function bashScript(model: CompletionModel = completionModel()): string {
  const valued = valuedFlags(model);
  const commands = model.commands.map((command) => command.name);
  const valueCases = [...valued.entries()].map(([name, value]) => `    ${name}) ${bashValues(value)}; return 0 ;;`);
  const commandCases = model.commands.filter((command) => command.name !== "create").map((command) => {
    const flags = allNames(command.flags).join(" ");
    const positional = command.positional ? bashValues(command.positional) : "COMPREPLY=()";
    return [
      `    ${command.name})`,
      `      if [[ "$cur" == -* ]]; then COMPREPLY=( $(compgen -W "${flags}" -- "$cur") ); else ${positional}; fi`,
      "      ;;",
    ].join("\n");
  });
  return `# praxiflow shell completion for bash, generated by: praxiflow completion bash
# Load it in this shell:  source <(praxiflow completion bash)
# Load it in every shell: praxiflow completion bash > ~/.local/share/bash-completion/completions/praxiflow
_praxiflow_completion() {
  local cur prev word command i
  COMPREPLY=()
  cur="\${COMP_WORDS[COMP_CWORD]}"
  prev=""
  if [ "$COMP_CWORD" -gt 0 ]; then prev="\${COMP_WORDS[COMP_CWORD-1]}"; fi
  # The command is the first word that is not an option or an option's value.
  command=""
  i=1
  while [ "$i" -lt "$COMP_CWORD" ]; do
    word="\${COMP_WORDS[i]}"
    case "$word" in
      ${[...valued.keys()].join("|")}) i=$((i + 2)); continue ;;
      -*) ;;
      *) command="$word"; break ;;
    esac
    i=$((i + 1))
  done
  case " ${commands.join(" ")} " in
    *" $command "*) ;;
    *) command="" ;;
  esac
  case "$prev" in
${valueCases.join("\n")}
  esac
  case "$command" in
${commandCases.join("\n")}
    *)
      if [[ "$cur" == -* ]]; then
        COMPREPLY=( $(compgen -W "${allNames(model.createFlags).join(" ")}" -- "$cur") )
      else
        COMPREPLY=( $(compgen -W "${commands.join(" ")}" -- "$cur") )
      fi
      ;;
  esac
  return 0
}
complete -o default -F _praxiflow_completion praxiflow
`;
}

/* ------------------------------------------------------------------- zsh */

/** A single-quoted zsh word. */
function zshQuote(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

/** "name:description" for _describe, with colons in the name escaped. */
function describeItem(name: string, description: string): string {
  return zshQuote(`${name.replace(/:/g, "\\:")}:${description}`);
}

function zshValues(value: NonNullable<CompletionFlag["value"]>): string {
  if (value.kind === "file") return "_files";
  if (value.kind === "dir") return "_files -/";
  if (value.values) return `compadd -- ${value.values.map(zshQuote).join(" ")}`;
  return "_message 'value'";
}

function zshFlagArray(name: string, flags: readonly CompletionFlag[]): string {
  const items = flags.flatMap((flag) => flag.names.map((flagName) => describeItem(flagName, flag.description)));
  return `    local -a ${name}\n    ${name}=(\n${items.map((item) => `      ${item}`).join("\n")}\n    )`;
}

export function zshScript(model: CompletionModel = completionModel()): string {
  const valued = valuedFlags(model);
  const commandItems = model.commands.map((command) => `    ${describeItem(command.name, command.description)}`);
  const valueCases = [...valued.entries()].map(([name, value]) => `    (${name}) ${zshValues(value)}; return ;;`);
  const commandCases = model.commands.filter((command) => command.name !== "create").map((command) => [
    `  (${command.name})`,
    zshFlagArray("flags", command.flags),
    `    if [[ $PREFIX == -* ]]; then _describe -t options 'option' flags; else ${command.positional ? zshValues(command.positional) : "_message 'no more arguments'"}; fi`,
    "    ;;",
  ].join("\n"));
  return `#compdef praxiflow
# praxiflow shell completion for zsh, generated by: praxiflow completion zsh
# Load it in this shell (after compinit):  source <(praxiflow completion zsh)
# Load it in every shell: praxiflow completion zsh > "\${fpath[1]}/_praxiflow"
_praxiflow() {
  local -a commands
  commands=(
${commandItems.join("\n")}
  )
  # The command is the first word that is not an option or an option's value.
  local command="" word
  local -i i=2
  while (( i < CURRENT )); do
    word=\${words[i]}
    case $word in
      (${[...valued.keys()].join("|")}) (( i += 2 )); continue ;;
      (-*) ;;
      (*) command=$word; break ;;
    esac
    (( i++ ))
  done
  case " ${model.commands.map((command) => command.name).join(" ")} " in
    (*" $command "*) ;;
    (*) command="" ;;
  esac
  case \${words[CURRENT-1]} in
${valueCases.join("\n")}
  esac
  case $command in
${commandCases.join("\n")}
  (*)
${zshFlagArray("flags", model.createFlags)}
    if [[ $PREFIX == -* ]]; then _describe -t options 'option' flags; else _describe -t commands 'command' commands; fi
    ;;
  esac
}
if [[ "\${funcstack[1]}" == "_praxiflow" ]]; then
  _praxiflow "$@"
else
  compdef _praxiflow praxiflow
fi
`;
}

/* ------------------------------------------------------------------ fish */

function fishQuote(text: string): string {
  return `'${text.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

function fishFlag(condition: string, flag: CompletionFlag): string[] {
  return flag.names.map((name) => {
    const option = name.startsWith("--") ? `-l ${name.slice(2)}` : `-s ${name.slice(1)}`;
    let values = "";
    if (flag.value?.kind === "file") values = " -r -a '(__fish_complete_path (commandline -ct))'";
    else if (flag.value?.kind === "dir") values = " -x -a '(__fish_complete_directories (commandline -ct))'";
    else if (flag.value?.values) values = ` -x -a ${fishQuote(flag.value.values.join(" "))}`;
    else if (flag.value) values = " -x";
    return `complete -c praxiflow -n ${fishQuote(condition)} ${option}${values} -d ${fishQuote(flag.description)}`;
  });
}

export function fishScript(model: CompletionModel = completionModel()): string {
  const names = model.commands.map((command) => command.name).join(" ");
  const others = model.commands.filter((command) => command.name !== "create").map((command) => command.name).join(" ");
  const lines = [
    "# praxiflow shell completion for fish, generated by: praxiflow completion fish",
    "# Load it in this shell:  praxiflow completion fish | source",
    "# Load it in every shell: praxiflow completion fish > ~/.config/fish/completions/praxiflow.fish",
    "complete -c praxiflow -f",
    ...model.commands.map((command) =>
      `complete -c praxiflow -n ${fishQuote(`not __fish_seen_subcommand_from ${names}`)} -a ${command.name} -d ${fishQuote(command.description)}`),
    // The create flags apply before any command and after "create".
    ...model.createFlags.flatMap((flag) => fishFlag(`not __fish_seen_subcommand_from ${others}`, flag)),
  ];
  for (const command of model.commands) {
    if (command.name === "create") continue;
    const condition = `__fish_seen_subcommand_from ${command.name}`;
    lines.push(...command.flags.flatMap((flag) => fishFlag(condition, flag)));
    const positional = command.positional;
    if (positional?.values) lines.push(`complete -c praxiflow -n ${fishQuote(condition)} -a ${fishQuote(positional.values.join(" "))}`);
    else if (positional?.kind === "file") lines.push(`complete -c praxiflow -n ${fishQuote(condition)} -F`);
    else if (positional?.kind === "dir") lines.push(`complete -c praxiflow -n ${fishQuote(condition)} -a '(__fish_complete_directories (commandline -ct))'`);
  }
  return `${lines.join("\n")}\n`;
}

export function completionScript(shell: CompletionShell): string {
  switch (shell) {
    case "bash":
      return bashScript();
    case "zsh":
      return zshScript();
    case "fish":
      return fishScript();
  }
}

export function formatCompletionHelp(): string {
  return [
    "Examples:",
    "  source <(praxiflow completion bash)            # bash, this shell",
    "  source <(praxiflow completion zsh)             # zsh, this shell (after compinit)",
    "  praxiflow completion fish | source             # fish, this shell",
    "  praxiflow completion zsh > \"${fpath[1]}/_praxiflow\"   # zsh, every shell",
    "",
    "Usage:",
    "  praxiflow completion <bash|zsh|fish>",
    "",
    "Print a shell completion script for every praxiflow command, option and value.",
    "",
    "Options:",
    `  ${"-h, --help".padEnd(24)}Show this help`,
  ].join("\n");
}
