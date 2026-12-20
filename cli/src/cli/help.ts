import { OPTIONS } from "./command";

function formatOptions(group: (typeof OPTIONS)[number]["group"]): string {
  return OPTIONS.filter((option) => option.group === group).map((option) => {
    const names = option.names.join(", ") + (option.value ? ` <${option.value}>` : "");
    return `  ${names.padEnd(38)}${option.description}`;
  }).join("\n");
}

export function formatHelp(): string {
  return `Praxis Flow

Usage:
  praxiflow                              Start the interactive project builder
  praxiflow [project-name] --quick       Create with recommended defaults
  praxiflow <project-name> --type <type> [answer flags]
                                        Create without prompts; unanswered questions use defaults
  praxiflow --config <file>              Create from a Praxis configuration file or team preset
  praxiflow --config <file> --out <dir>  Regenerate a project into a new folder
  praxiflow create [project-name]        Compatibility alias for the builder
  praxiflow create [project-name] --quick
                                        Create with recommended defaults
  praxiflow create --config <file>       Create from a Praxis configuration file
  praxiflow options [--json]             List every question, its values and the rules
  praxiflow propose "<description>" [--name <name>] [--json]
                                        Propose a configuration from a plain description
  praxiflow schema                       Print the JSON Schema of praxis.config.json
  praxiflow mcp                          Start the MCP server on stdio (for AI agents)
  praxiflow help                         Show this help

After day one (run inside a generated project; each has --help):
  praxiflow add <module>                 Add a module, e.g. cache.redis or sentry
  praxiflow doctor                       Check the project against praxis.config.json
  praxiflow diff                         Show changes relative to the foundation
  praxiflow client <openapi> --out <dir> Generate a typed TypeScript API client


Modes:
${formatOptions("mode")}

Answer flags (each answers one builder question; no prompts are shown):
${formatOptions("answer")}

Output:
${formatOptions("output")}

Run options:
${formatOptions("run")}

Information:
${formatOptions("info")}

Without a terminal (CI, agents, pipes):
  The interactive builder needs a terminal. Use --quick or answer flags with a
  project name, or --config with a praxis.config.json file. All print plain
  text; add --json for one machine-readable document and --dry-run to write
  nothing. Every unsupported value is reported with the valid values.

Team presets:
  A configuration file may contain "extends": "<path>" (or a list of paths).
  The named files are read first and this file is laid over them, so a team
  file sets the stack and each service's file sets only its name:
    { "extends": "../team.praxis.json", "name": "orders" }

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
  praxiflow <project-name> --type <fullstack|frontend|backend|pro> [answer flags]
  praxiflow --config <praxis.config.json> [<project-name>] [--no-install] [--no-git] [--out <dir>]
Add --json for machine-readable output and --dry-run to write nothing.
"praxiflow options" lists every answer flag and its values.

Run "praxiflow --help" for every option.`;
}
