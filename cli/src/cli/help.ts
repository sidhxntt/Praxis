import { OPTIONS } from "./command";

function formatOptions(): string {
  return OPTIONS.map((option) => {
    const names = option.names.join(", ") + (option.value ? ` <${option.value}>` : "");
    return `  ${names.padEnd(38)}${option.description}`;
  }).join("\n");
}

export function formatHelp(): string {
  return `Praxis Flow

Usage:
  praxiflow                              Start the interactive project builder
  praxiflow [project-name] --quick       Create with recommended defaults
  praxiflow --config <file>              Create from a Praxis configuration file
  praxiflow --config <file> --out <dir>  Regenerate a project into a new folder
  praxiflow create [project-name]        Compatibility alias for the builder
  praxiflow create [project-name] --quick
                                        Create with recommended defaults
  praxiflow create --config <file>       Create from a Praxis configuration file
  praxiflow help                         Show this help

After day one (run inside a generated project; each has --help):
  praxiflow add <module>                 Add a module, e.g. cache.redis or sentry
  praxiflow doctor                       Check the project against praxis.config.json
  praxiflow diff                         Show changes relative to the foundation
  praxiflow client <openapi> --out <dir> Generate a typed TypeScript API client

Options:
${formatOptions()}

Without a terminal (CI, agents, pipes):
  The interactive builder needs a terminal. Use --quick with a project name,
  or --config with a praxis.config.json file. Both print plain text.

Frontend UI:
  Frameworks: Next.js, Vite (React), Vue, Astro, Angular (TypeScript only)
  Next.js, Vite, Vue, and Astro support JavaScript and TypeScript.
  Choose a plain Tailwind + shadcn starter or, with Next.js or Vite, one of the landing-page heroes.
  Template selection uses a private local visual gallery with a terminal fallback.
  Selected projects include their design guidance in DESIGN.md.

Help forms:
  praxiflow help
  praxiflow --help
  praxiflow -h`;
}

/** Printed when the interactive builder is started without a terminal. */
export function formatNonInteractiveUsage(): string {
  return `The interactive builder needs a terminal, and none is attached.

Run Praxis non-interactively with one of:
  praxiflow <project-name> --quick [--no-install] [--no-git] [--out <dir>]
  praxiflow --config <praxis.config.json> [<project-name>] [--no-install] [--no-git] [--out <dir>]

Run "praxiflow --help" for every option.`;
}
