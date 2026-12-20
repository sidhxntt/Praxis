export type CreateMode = "quick" | "custom" | "config";

export interface CreateCommand {
  kind: "create";
  projectName?: string;
  mode: CreateMode;
  configPath?: string;
  /** False with --no-install. A per-run choice; never saved to the config. */
  installDependencies: boolean;
  /** False with --no-git. A per-run choice; never saved to the config. */
  initializeGit: boolean;
  /** --out: the folder to write the project to, instead of ./<name>. */
  outDir?: string;
}

export type ParsedCommand =
  | { kind: "help" }
  | { kind: "version" }
  | CreateCommand;

/**
 * One entry per option. Adding a flag means adding a row here, so the parser
 * stays extensible as more non-interactive options are added.
 */
interface OptionSpec {
  names: readonly string[];
  /** Value placeholder for help text; options without one are switches. */
  value?: string;
  description: string;
  apply(state: ParseState, value: string | undefined): void;
}

interface ParseState {
  help: boolean;
  version: boolean;
  mode?: CreateMode;
  configPath?: string;
  installDependencies: boolean;
  initializeGit: boolean;
  outDir?: string;
}

function chooseMode(state: ParseState, candidate: CreateMode): void {
  if (state.mode && state.mode !== candidate) {
    throw new Error('Choose only one of "--custom", "--quick", or "--config".');
  }
  state.mode = candidate;
}

export const OPTIONS: readonly OptionSpec[] = [
  {
    names: ["--custom"],
    description: "Use the interactive builder (default)",
    apply: (state) => chooseMode(state, "custom"),
  },
  {
    names: ["--quick"],
    description: "Use recommended defaults",
    apply: (state) => chooseMode(state, "quick"),
  },
  {
    names: ["--config"],
    value: "file",
    description: "Load configuration from a file (also --config=<file>)",
    apply: (state, value) => {
      chooseMode(state, "config");
      state.configPath = value;
    },
  },
  {
    names: ["--out"],
    value: "dir",
    description: "Write the project to this folder instead of ./<name>",
    apply: (state, value) => {
      state.outDir = value;
    },
  },
  {
    names: ["--no-install"],
    description: "Skip dependency installation",
    apply: (state) => {
      state.installDependencies = false;
    },
  },
  {
    names: ["--no-git"],
    description: "Skip git init",
    apply: (state) => {
      state.initializeGit = false;
    },
  },
  {
    names: ["-v", "--version"],
    description: "Print the Praxis version",
    apply: (state) => {
      state.version = true;
    },
  },
  {
    names: ["-h", "--help"],
    description: "Show this help",
    apply: (state) => {
      state.help = true;
    },
  },
];

function findOption(name: string): OptionSpec | undefined {
  return OPTIONS.find((option) => option.names.includes(name));
}

export function parseCommand(args: string[]): ParsedCommand {
  const createArguments = args[0] === "create" ? args.slice(1) : args;

  if (createArguments[0] === "help") {
    if (createArguments.length > 1 && !isHelpFlag(createArguments[1])) {
      throw new Error(
        `Unexpected argument "${createArguments[1]}". Run "praxiflow help" for usage.`,
      );
    }
    return { kind: "help" };
  }

  if (["legacy", "destroy"].includes(args[0])) {
    throw new Error(
      `Unknown command "${args[0]}". Run "praxiflow help" for usage.`,
    );
  }

  const state: ParseState = {
    help: false,
    version: false,
    installDependencies: true,
    initializeGit: true,
  };
  let projectName: string | undefined;
  const errors: Error[] = [];

  for (let index = 0; index < createArguments.length; index += 1) {
    const argument = createArguments[index];
    if (!argument.startsWith("-") || argument === "-") {
      if (projectName === undefined) projectName = argument;
      else errors.push(new Error(`Unexpected argument "${argument}". Run "praxiflow help" for usage.`));
      continue;
    }

    const equals = argument.indexOf("=");
    const name = argument.startsWith("--") && equals > 0 ? argument.slice(0, equals) : argument;
    const inlineValue = name === argument ? undefined : argument.slice(equals + 1);
    const option = findOption(name);
    if (!option) {
      errors.push(new Error(`Unknown option "${name}". Run "praxiflow help" for usage.`));
      continue;
    }

    let value: string | undefined;
    if (option.value) {
      value = inlineValue ?? createArguments[index + 1];
      if (inlineValue === undefined) {
        if (value === undefined || value.startsWith("-")) {
          errors.push(new Error(`${name} requires ${option.value === "file" ? "a file path" : "a folder path"}`));
          continue;
        }
        index += 1;
      } else if (value === "") {
        errors.push(new Error(`${name} requires ${option.value === "file" ? "a file path" : "a folder path"}`));
        continue;
      }
    } else if (inlineValue !== undefined) {
      errors.push(new Error(`${name} does not take a value`));
      continue;
    }

    try {
      option.apply(state, value);
    } catch (error) {
      errors.push(error as Error);
    }
  }

  // --help and --version win wherever they appear, so `praxiflow my-app --help`
  // prints help instead of failing on the name.
  if (state.help) return { kind: "help" };
  if (state.version) return { kind: "version" };
  if (errors.length > 0) throw errors[0];

  return {
    kind: "create",
    projectName,
    mode: state.mode ?? "custom",
    configPath: state.configPath,
    installDependencies: state.installDependencies,
    initializeGit: state.initializeGit,
    outDir: state.outDir,
  };
}

function isHelpFlag(argument: string): boolean {
  return argument === "-h" || argument === "--help";
}
