import { PRO_CAPABILITY_IMPLICATIONS, proCapabilities, ProCapability } from "../config/pro";
import { featureDescription, FEATURES } from "./catalog";
import { adoptable, adoptionNeeds } from "../adopt/registry";
import { ADOPT_FLAGS, FEATURE_FLAGS, OPTIONS, TEMPLATES_FLAGS } from "./command";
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

/** The product line every help screen starts from (spec 17, F4). */
export const TAGLINE = "the architecture foundation for agentic development";

export function formatHelp(): string {
  return `Praxis ${praxisVersion()}: ${TAGLINE}
Production-ready projects whose architecture stays enforced, for people and
the coding agents working with them.

Examples:
  npx praxiflow                                   # the builder: a few questions
  npx praxiflow my-app --quick                    # recommended stack
  npx praxiflow api --type backend --stack django --capabilities recommended
  npx praxiflow app --architecture serverless --platform supabase
  npx praxiflow shop --type fullstack --framework vite --auth clerk
  npx praxiflow site --type frontend --framework astro --dry-run
  npx praxiflow propose "a booking site for my yoga studio"
  cd my-app && npx praxiflow add resource orders --fields "title:string"
  cd my-app && npx praxiflow verify --fast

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
    ["praxiflow templates [--out <dir>]", "Pick a template in the browser"],
    ["praxiflow feature <name>", "One feature for any project (SEO, …)"],
    ["praxiflow adopt", `Bring an existing ${adoptable("or")} backend onto it`],
    ["praxiflow schema", "JSON Schema of praxis.config.json"],
    ["praxiflow schema --output verify", "JSON Schema of verify --json"],
    ["praxiflow schema --output <command>", "… of any command's --json output"],
    ["praxiflow mcp", "MCP server on stdio, for AI agents"],
    ["praxiflow completion <bash|zsh|fish>", "Shell completion script"],
    ["praxiflow help", "This help"],
  ], COMMAND_COLUMN)}

Inside a generated project (each has --help):
${table([
    ["praxiflow", "Status and the command to run next"],
    ["praxiflow view", "Read-only dashboard in the browser"],
    ["praxiflow verify [--fast] [--json]", "Static checks, tests and runtime"],
    ["praxiflow add resource <name>", "Feature module, model, migration, API"],
    ["praxiflow add endpoint <module> …", "One route in a feature module"],
    ["praxiflow add job|migration …", "A background job; an empty migration"],
    ["praxiflow add function|internal …", "Convex: a function; an internal one"],
    ["praxiflow add function|rpc …", "Supabase: an Edge Function; a security definer RPC"],
    ["praxiflow explain <path>", "Layer, rules and generator for a path"],
    ["praxiflow sync [--dry-run]", "Rewrite agent files from the record"],
    ["praxiflow add <module>", "Add a module; alone, list them"],
    ["praxiflow doctor", "Check against praxis.config.json"],
    ["praxiflow doctor --fix", "Apply known fixes and new files"],
    ["praxiflow diff", "Changes since generation"],
    ["praxiflow upgrade [--dry-run]", "Move onto this version's foundation"],
    ["praxiflow client <openapi> --out <dir>", "Typed TypeScript API client"],
  ], COMMAND_COLUMN)}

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

Backends:
${paragraph("Server (--architecture server, the default): TypeScript + Express, Python + Django/DRF or Go + Gin (--stack), each with PostgreSQL, Docker Compose and the production baseline (health probes, graceful shutdown, structured logs, request IDs, rate limits, idempotency, CI). Add capabilities with --capabilities and infrastructure with --infrastructure.")}
${paragraph("Serverless (--architecture serverless): Convex or Supabase (--platform), with platform auth or Clerk, the capabilities that apply to the platform (each refused one says why) and dev and prod environments (--environments).")}
${paragraph("With --type fullstack any frontend pairs with any of these backends.")}
${paragraph(`${capabilitiesAdding("kubernetes")} add Kubernetes.`)}
${paragraph(`${capabilitiesAdding("terraform")} add Terraform, which needs --cloud.`)}
${paragraph("The 1.x flags --type pro, --stack python-django|go-gin and --auth self-hosted still work, each with a one-line deprecation notice.")}

Frontend UI:
  Frameworks: Next.js, Vite (React), Vue, Astro, Angular (TypeScript only)
  Next.js, Vite, Vue, and Astro support JavaScript and TypeScript.
${paragraph("Choose a plain Tailwind + shadcn starter or, on any framework, one of the landing-page templates. Template selection uses a private local visual gallery with a terminal fallback. Every frontend includes DESIGN.md and theme.css: the hero's design, or the starter's.")}

Every project:
  praxis.config.json records the choices, the Praxis version and the modules.
  AGENTS.md, ARCHITECTURE.md and CLAUDE.md tell coding agents how it is built;
  praxis.architecture.json is the record verify and doctor enforce.
  If installing dependencies or git init fails, the project is kept and the
  command to finish is printed. What Praxis generates is yours; a landing-page
  template has one limit, in the project's NOTICE. Praxis itself is free and
  source-available, under PolyForm Shield 1.0.0.

Exit codes:
${table(EXIT_CODE_ROWS, 8)}

Help forms:
  praxiflow help, praxiflow --help, praxiflow -h; praxiflow <command> --help

Docs: https://praxissflow.netlify.app/docs`;
}

/** Help for the commands the main parser handles; each starts with examples (spec 11.2). */
const COMMAND_HELP: Readonly<Record<"create" | "options" | "propose" | "schema" | "mcp" | "templates" | "feature" | "adopt", { examples: string[]; usage: string; summary: string; options: Array<[string, string]> }>> = {
  create: {
    examples: [
      "praxiflow create                       # the builder (also praxiflow alone)",
      "praxiflow create shop --quick          # recommended stack, no questions",
      "praxiflow create api --type backend --stack gin --capabilities recommended",
      "praxiflow create app --architecture serverless --platform convex --dry-run --json",
    ],
    usage: "praxiflow create [project-name] [--quick | --config <file> | answer flags] [--out <dir>] [--no-install] [--no-git] [--dry-run] [--json]",
    summary: "Create a project: with the interactive builder at a terminal, or with no questions from --quick, answer flags or --config. Every builder question has a flag (praxiflow options lists them). --dry-run prints the plan, with the folder tree and why each module is there, and writes nothing.",
    options: [
      ["--quick", "Recommended defaults; answer flags may override them"],
      ["--config <file>", "A praxis.config.json or team preset"],
      ["--out <dir>", "Write the project to this folder instead of ./<name>"],
      ["--no-install", "Skip dependency installation"],
      ["--no-git", "Skip git init"],
      ["--dry-run", "Resolve and report what would be written; write nothing"],
      ["--json", "One JSON document (praxiflow schema --output create)"],
    ],
  },
  options: {
    examples: ["praxiflow options", "praxiflow options --json   # what the website and agents read"],
    usage: "praxiflow options [--json]",
    summary: "List every builder question, the flag that answers it, its values with a one-line description of each, its default, and the rules: which capabilities each serverless platform refuses and why, and what this build cannot compose yet.",
    options: [["--json", "One JSON document (praxiflow schema --output options)"]],
  },
  propose: {
    examples: [
      'praxiflow propose "a booking site for my yoga studio where clients log in"',
      'praxiflow propose "a Supabase backend for a todo app" --name todos --json',
    ],
    usage: 'praxiflow propose "<description>" [--name <name>] [--json]',
    summary: "Propose a schema version 4 configuration for a plain-language description, with a one-line reason for each choice and notes on what Praxis does not generate. Deterministic rules, no network. Run the create command it prints, or save the configuration as <name>.praxis.json (not praxis.config.json, which marks a folder as a project) and create it with praxiflow --config <name>.praxis.json.",
    options: [["--name <name>", "The project name (default: the one the description gives, else my-app)"], ["--json", "One JSON document (praxiflow schema --output propose)"]],
  },
  schema: {
    examples: ["praxiflow schema                       # praxis.config.json", "praxiflow schema --output upgrade      # upgrade --json"],
    usage: "praxiflow schema [--output <name>]",
    summary: "Print a JSON Schema (draft-07): of praxis.config.json, or with --output of a command's --json output. Each output schema carries its format version in its title.",
    options: [["--output <name>", "config, create, options, propose, add, doctor, diff, upgrade, verify, add-<generator>, sync, explain, status, templates, feature or adopt"]],
  },
  mcp: {
    examples: ["praxiflow mcp", "npx -y praxiflow@latest mcp   # as an MCP client starts it"],
    usage: "praxiflow mcp",
    summary: "Start the MCP server on stdio, for AI agents. Every command that reads or changes a project has a tool with the same inputs and the same JSON output; list_options, propose_config, validate_config, dry_run and create_project create new projects.",
    options: [],
  },
  templates: {
    examples: [
      "praxiflow templates                              # pick one, print its id",
      "praxiflow templates --framework vite --out ../picked --json",
    ],
    usage: "praxiflow templates [--framework <name>] [--out <dir>] [--language <name>] [--timeout <seconds>] [--json]",
    summary: "Open the local template gallery and wait for a person to pick a landing-page template, or the starter page. With --out, also write a frontend-only project with the pick into that empty folder and list the files to copy into an existing project (Praxis does not change one itself).",
    options: Object.entries(TEMPLATES_FLAGS).map(([flag, option]) => [option.value ? `${flag} <${option.value}>` : flag, option.description]),
  },
  feature: {
    examples: [
      "praxiflow feature seo                            # in the frontend's folder",
      "praxiflow feature design",
      "praxiflow feature jwt-auth --stack express --out ../jwt-reference",
    ],
    usage: "praxiflow feature <name> [--framework <name>] [--stack <name>] [--project <dir>] [--out <dir>] [--json]",
    summary: "Get one Praxis feature for a project Praxis did not generate. seo and design add files to the project, never overwrite one, and list the edits left to you. The others are backend features: they write reference code and a porting guide to a separate folder, to read and rewrite in your own project. They are not drop-in. In a project Praxis generated, use praxiflow add for those.",
    options: [
      ...Object.entries(FEATURE_FLAGS).map(([flag, option]): [string, string] => [option.value ? `${flag} <${option.value}>` : flag, option.description]),
      ...FEATURES.map((feature): [string, string] => [feature, featureDescription(feature)]),
    ],
  },
  adopt: {
    examples: [
      "praxiflow adopt --check                          # can this repository be adopted?",
      "praxiflow adopt --check --project server         # the backend in the folder server/",
      "praxiflow adopt                                  # start: writes praxis.adoption.json",
      "praxiflow adopt --next                           # check this stage, go to the next",
    ],
    usage: "praxiflow adopt [--check | --next] [--config <file>] [--project <dir>] [--json]",
    summary: `Bring an existing ${adoptable("or")} backend onto the Praxis architecture, in place. --check reports whether it can be adopted, why not, and what would change. Without it the adoption starts, and each --next checks a stage and gives the next steps: tests that record what the API does today, the files Praxis adds, the move of your code into its layers, and the hand-over, after which this is a Praxis project. Your agent does the work; the checks run in a temporary copy, without your .env files, against a PostgreSQL started in Docker. Praxis never changes your code or commits. It needs ${adoptionNeeds("one application, a clean Git tree and a branch of its own")}. It exits 1 when something blocks the adoption or a check fails. Other stacks are not available yet.`,
    options: Object.entries(ADOPT_FLAGS).map(([flag, option]) => [option.value ? `${flag} <${option.value}>` : flag, option.description]),
  },
};

export type HelpTopic = keyof typeof COMMAND_HELP;
export const HELP_TOPICS = Object.keys(COMMAND_HELP) as HelpTopic[];

export function formatCommandHelp(topic: HelpTopic): string {
  const help = COMMAND_HELP[topic];
  return [
    "Examples:",
    ...help.examples.map((example) => `  ${example}`),
    "",
    "Usage:",
    `  ${help.usage}`,
    "",
    wrapWords(help.summary, WIDTH - 2).join("\n"),
    ...(help.options.length ? ["", "Options:", table(help.options, 26)] : []),
    `  ${"-h, --help".padEnd(24)}Show this help`,
  ].join("\n");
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
