import { PRO_CAPABILITY_IMPLICATIONS, proCapabilities, ProCapability } from "../config/pro";
import { OPTIONS } from "./command";

/** The capabilities (other than Terraform) that add `target`, e.g. "autoscaling, high-availability and cloud-secrets". */
function capabilitiesAdding(target: ProCapability): string {
  const names = proCapabilities.filter(
    (capability) => capability !== "terraform" && (PRO_CAPABILITY_IMPLICATIONS[capability] ?? []).includes(target),
  );
  const text = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names.join("");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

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
  praxiflow doctor --fix                 Apply known fixes and newer template files; record fingerprints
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
  Every frontend includes DESIGN.md and theme.css: the hero's design, or the starter's.

Praxis Pro (--type pro):
  A Django/DRF or Go/Gin API with Docker Compose and the capabilities you pick.
  ${capabilitiesAdding("kubernetes")} add Kubernetes.
  ${capabilitiesAdding("terraform")} add Terraform, which needs --cloud.
  Free and MIT-licensed, like the rest of Praxis.

Every project:
  praxis.config.json records the choices, the Praxis version and the modules.
  AGENTS.md, ARCHITECTURE.md and CLAUDE.md tell coding agents how it is built.
  If installing dependencies or git init fails, the project is kept and the
  command to finish is printed.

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
