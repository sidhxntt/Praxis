import { PRO_CAPABILITY_IMPLICATIONS, proCapabilities, ProCapability } from "../config/pro";
import { OPTIONS } from "./command";
import { praxisVersion } from "../config/record";
import { wrapWords } from "./text";
import { EXIT_CODES, ExitCodeName } from "./exitCodes";

const EXIT_CODE_TEXT: Readonly<Record<ExitCodeName, string>> = {
  success: "Success",
  findings: "Ran and found problems (verify or doctor findings, failing tests)",
  usage: "Usage error: unknown command, option or value",
  environment: "A required tool is missing; nothing was written",
  composition: "Composition conflict or missing anchor; nothing was written",
  postGeneration: "Install or git init failed; the project was kept",
  interrupted: "Interrupted (Ctrl-C); staging was removed",
};
const EXIT_CODE_ROWS = (Object.keys(EXIT_CODES) as ExitCodeName[])
  .map((name) => [String(EXIT_CODES[name]), EXIT_CODE_TEXT[name]] as const);

/** The capabilities (other than Terraform) that add `target`, e.g. "autoscaling, high-availability and cloud-secrets". */
function capabilitiesAdding(target: ProCapability): string {
  const names = proCapabilities.filter(
    (capability) => capability !== "terraform" && (PRO_CAPABILITY_IMPLICATIONS[capability] ?? []).includes(target),
  );
  const text = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names.join("");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const WIDTH = 80;

/** Rows of "  <left><padding><right>", the right column wrapped to WIDTH. */
function table(rows: ReadonlyArray<readonly [string, string]>, column: number): string {
  return rows.map(([left, right]) => {
    const lines = wrapWords(right, WIDTH - column);
    const first = left.length + 2 < column
      ? `  ${left.padEnd(column - 2)}${lines[0] ?? ""}`
      : `  ${left}\n${" ".repeat(column)}${lines[0] ?? ""}`;
    return [first, ...lines.slice(1).map((line) => `${" ".repeat(column)}${line}`)].join("\n");
  }).join("\n");
}

function formatOptions(group: (typeof OPTIONS)[number]["group"]): string {
  return table(
    OPTIONS.filter((option) => option.group === group).map((option) => [
      option.names.join(", ") + (option.value ? ` <${option.value}>` : ""),
      option.description,
    ] as const),
    34,
  );
}

function paragraph(text: string): string {
  return wrapWords(text, WIDTH - 2).map((line) => `  ${line}`).join("\n");
}

const COMMAND_COLUMN = 42;

export function formatHelp(): string {
  return `Praxis Flow ${praxisVersion()}
Frontend, backend, full-stack and production-backend projects, composed from
modules and ready to run.

Usage:
  praxiflow [project-name] [options]      Create a project
  praxiflow <command> [options]           Run a command

Create a project:
${table([
    ["praxiflow", "Answer a few questions"],
    ["praxiflow [project-name] --quick", "Recommended stack, no questions"],
    ["praxiflow <project-name> --type <type>", "No questions; flags answer them"],
    ["praxiflow --config <file>", "From a praxis.config.json or preset"],
    ["praxiflow --config <file> --out <dir>", "Regenerate into a new folder"],
    ["praxiflow create [project-name]", "Alias of praxiflow [project-name]"],
  ], COMMAND_COLUMN)}

Explore and plan:
${table([
    ["praxiflow options [--json]", "Every question, value and rule"],
    ["praxiflow propose \"<description>\"", "A configuration for a description"],
    ["praxiflow schema", "JSON Schema of praxis.config.json"],
    ["praxiflow schema --output verify", "JSON Schema of verify --json"],
    ["praxiflow schema --output add-resource", "… of add resource --json (and the rest)"],
    ["praxiflow schema --output status", "… of sync, explain or status --json"],
    ["praxiflow mcp", "MCP server on stdio, for AI agents"],
    ["praxiflow completion <bash|zsh|fish>", "Shell completion script"],
    ["praxiflow help", "This help"],
  ], COMMAND_COLUMN)}

Inside a generated project (each has --help):
${table([
    ["praxiflow", "Status and the command to run next"],
    ["praxiflow verify [--fast] [--json]", "Static checks, tests and runtime"],
    ["praxiflow sync [--dry-run]", "Rewrite agent files from the record"],
    ["praxiflow explain <path>", "Layer, rules and generator for a path"],
    ["praxiflow add <module>", "Add a module; alone, list them"],
    ["praxiflow add resource <name>", "Feature module, model, migration, API"],
    ["praxiflow add endpoint <module> …", "One route in a feature module"],
    ["praxiflow add function|internal …", "Convex: a function; an internal one"],
    ["praxiflow add job|migration …", "A background job; an empty migration"],
    ["praxiflow add function|rpc …", "Supabase: an Edge Function; a security definer RPC"],
    ["praxiflow doctor", "Check against praxis.config.json"],
    ["praxiflow doctor --fix", "Apply known fixes and new files"],
    ["praxiflow diff", "Changes since generation"],
    ["praxiflow client <openapi> --out <dir>", "Typed TypeScript API client"],
  ], COMMAND_COLUMN)}

Examples:
  npx praxiflow                                   # answer a few questions
  npx praxiflow my-app --quick                    # recommended stack
  npx praxiflow site --type frontend --framework astro
  npx praxiflow shop --type fullstack --framework vite --auth clerk
  npx praxiflow api --type backend --stack gin --capabilities recommended
  npx praxiflow site --type frontend --dry-run    # write nothing
  npx praxiflow propose "a booking site for my yoga studio"
  cd my-app && npx praxiflow add cache.redis

Modes:
${formatOptions("mode")}

Answer flags (each answers one builder question; "praxiflow options" lists all):
${formatOptions("answer")}

Output:
${formatOptions("output")}

Run options:
${formatOptions("run")}

Information:
${formatOptions("info")}

Without a terminal (CI, agents, pipes):
${paragraph("The interactive builder needs a terminal. Use --quick or answer flags with a project name, or --config with a praxis.config.json file. All print plain text; add --json for one machine-readable document and --dry-run to write nothing. Every unsupported value is reported with the valid values.")}

Team presets:
  A configuration file may contain "extends": "<path>" (or a list of paths).
  The named files are read first and this file is laid over them, so a team
  file sets the stack and each service's file sets only its name:
    { "extends": "../team.praxis.json", "name": "orders" }

Frontend UI:
  Frameworks: Next.js, Vite (React), Vue, Astro, Angular (TypeScript only)
  Next.js, Vite, Vue, and Astro support JavaScript and TypeScript.
${paragraph("Choose a plain Tailwind + shadcn starter or, with Next.js or Vite, one of the landing-page heroes. Template selection uses a private local visual gallery with a terminal fallback. Every frontend includes DESIGN.md and theme.css: the hero's design, or the starter's.")}

Backends (--architecture server|serverless):
  Server: TypeScript + Express, Python + Django/DRF or Go + Gin, each with
  PostgreSQL. Django and Gin take Docker Compose and the capabilities you pick;
  Express takes redis-cache in this build. Serverless (Convex, Supabase) is
  not available yet in this build. --type pro and --stack python-django|go-gin
  still work, with a deprecation notice.
${paragraph(`${capabilitiesAdding("kubernetes")} add Kubernetes.`)}
${paragraph(`${capabilitiesAdding("terraform")} add Terraform, which needs --cloud.`)}
  Free and MIT-licensed, like the rest of Praxis.

Every project:
  praxis.config.json records the choices, the Praxis version and the modules.
  AGENTS.md, ARCHITECTURE.md and CLAUDE.md tell coding agents how it is built.
  If installing dependencies or git init fails, the project is kept and the
  command to finish is printed.

Exit codes:
${table(EXIT_CODE_ROWS, 8)}

Help forms:
  praxiflow help, praxiflow --help, praxiflow -h; praxiflow <command> --help

Docs: https://github.com/sidhxntt/Praxis/wiki`;
}

/** Printed when the interactive builder is started without a terminal. */
export function formatNonInteractiveUsage(): string {
  return `The interactive builder needs a terminal, and none is attached.

Run Praxis non-interactively with one of:
  praxiflow <project-name> --quick [--no-install] [--no-git] [--out <dir>]
  praxiflow <project-name> --type <fullstack|frontend|backend> [answer flags]
  praxiflow --config <praxis.config.json> [<project-name>] [--no-install] [--no-git] [--out <dir>]
Add --json for machine-readable output and --dry-run to write nothing.
"praxiflow options" lists every answer flag and its values.

Run "praxiflow --help" for every option.`;
}
