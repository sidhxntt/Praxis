/**
 * Agent files written from the architecture record (spec 10.5, 10.6):
 * AGENTS.md, ARCHITECTURE.md, CLAUDE.md, the folder notes and the decision
 * records. Every renderer is pure: the same record gives the same bytes.
 */
import { checksPassedDatabase, DOCS_MCP_NAME, MCP_CONFIG_FILE, howToWork, mentionsAgentConfigs, mentionsHowToWork, mentionsMcpConfig, otherAgentConfigs, templateChangeSection, verifyChecksFrontend } from "../agentDocs/agentSetup";
import { designKitClaudeLines, designKitSection } from "../agentDocs/designKit";
import { bullets, code, document, fence, list, table } from "../agentDocs/markdown";
import {
  backendName,
  describeMayImport,
  generatorCommand,
  generatorDescriptor,
  importersOf,
  layerById,
  layerDocAnchor,
  layerKnowledge,
  projectPath,
  withMigrationTool,
} from "./model";
import { forPythonTool } from "./pythonTool";
import { ARCHITECTURE_RECORD_FILE } from "./record";
import { SERVERLESS_LAYOUT_STATEMENT, STACK_DESCRIPTORS } from "./stacks";
import { ArchitectureLayer, ArchitectureRecord, backendKind, FolderNote } from "./types";

export interface RenderOptions {
  /** The project's name, for headings. */
  projectName?: string;
  /** False when the project does without the design kit a frontend comes with (hasDesignKit). */
  designKit?: boolean;
}

export const DECISIONS_DIRECTORY = "docs/decisions";
export const FIRST_DECISION_FILE = `${DECISIONS_DIRECTORY}/0001-architecture.md`;
export const DECISION_TEMPLATE_FILE = `${DECISIONS_DIRECTORY}/template.md`;

const COMMAND_PURPOSES: Readonly<Record<string, string>> = {
  dev: "Start the development server (or the local platform stack) with reload",
  test: "Run the tests",
  "test:integration": "Run the integration tests against PostgreSQL at DATABASE_URL",
  lint: "Lint",
  typecheck: "Type check",
  architecture: "Check the layer rules (fails on a forbidden import)",
  contract: "Check openapi/openapi.yaml against the routes the router serves",
  migrate: "Apply committed migrations",
  worker: "Run the background-job worker (after a build)",
  scheduler: "Run the scheduler for the scheduled jobs (after a build)",
  seed: "Write the seed data; safe to run again (after migrate)",
  types: "Regenerate the generated types (CI fails when they are stale)",
  "deploy:check": "Dry-run the deploy: login, pending migrations, missing secrets; changes nothing",
  deploy: "Deploy in the fixed order (CI runs this on main)",
  verify: "Format, lint, type check, architecture, contracts, doctor, tests and runtime probes: run before you finish",
};

/** The five rules of the serverless model (reference patterns 1.1 and 3.1). */
const SERVERLESS_MODEL: Readonly<Record<"convex" | "supabase", string[]>> = {
  supabase: [
    "The database mutation is authoritative. Derived rows (notifications, feed items, audit events) are written by triggers or RPCs in the same transaction as the source write, never by a second client call.",
    "Edge Functions are integration adapters: they validate a request, authenticate an external caller, use a provider secret or call one narrow RPC. They never invent a second authorization model or become the only record of a state change.",
    "External delivery is not transactional: the database records intent (a row), a webhook or queue hands it to a function, the function calls the provider, and a status webhook updates the row by its provider id.",
    "Realtime is a freshness channel, not a source of truth: on reconnect, clients re-read the authorized table.",
    "A client retry meets a constraint, an idempotent upsert or a guarded RPC, never a second row.",
  ],
  convex: [
    "The mutation is authoritative. Derived rows (notifications, feed items, audit events) are written by the same mutation, in one transaction.",
    "Actions and HTTP actions are adapters: they change state only through internal mutations.",
    "Delivery is a row, then ctx.scheduler.runAfter, then an internal action, then a status httpAction that updates the row by provider id.",
    "Reactive queries are the freshness channel, not a source of truth.",
    "A retry meets a unique index check, an idempotency key or a guarded internal mutation, never a second row.",
  ],
};

function praxis(record: ArchitectureRecord): string {
  return `npx praxiflow@${record.praxisVersion}`;
}

function title(prefix: string, options: RenderOptions): string {
  return options.projectName ? `# ${prefix} — ${options.projectName}` : `# ${prefix}`;
}

function backendFolderNote(record: ArchitectureRecord): string | undefined {
  return record.root ? `Paths below are relative to ${code(`${record.root}/`)}, the backend folder.` : undefined;
}

function architectureLine(record: ArchitectureRecord): string {
  return record.architecture === "server"
    ? `${backendName(record)} (server architecture)`
    : `${backendName(record)} (serverless architecture)`;
}

function stackLines(record: ArchitectureRecord): string[] {
  const lines = [`Backend: ${architectureLine(record)}${record.root ? `, in ${code(`${record.root}/`)}` : ""}`];
  if (record.frontend !== null) lines.push(`Frontend: in ${code(record.frontend ? `${record.frontend}/` : "./")}`);
  lines.push(`Capabilities: ${record.capabilities.length ? record.capabilities.map(code).join(", ") : "none"}`);
  lines.push(`Features: ${record.features.length ? record.features.map(code).join(", ") : "none yet (add one with the resource generator)"}`);
  lines.push(...dependencyLines(record));
  return lines;
}

/** How dependencies are managed: the Node package manager, PDM or Go modules. */
function dependencyLines(record: ArchitectureRecord): string[] {
  const node = `Node package manager: ${record.packageManager} for every Node command; do not add another package manager's lockfile.`;
  if (record.language === "python") return ["Backend dependencies: PDM (pyproject.toml, pdm.lock).", ...(record.frontend !== null ? [node] : [])];
  if (record.language === "go") return ["Backend dependencies: Go modules (go.mod, go.sum).", ...(record.frontend !== null ? [node] : [])];
  return [node];
}

function either(values: string[]): string {
  if (values.length <= 1) return values.join("");
  return `${values.slice(0, -1).join(", ")} or ${values[values.length - 1]}`;
}

function toolWithVersions(record: ArchitectureRecord): string {
  const { tool, packages } = record.enforcement;
  const names = Object.keys(packages);
  const own = names.includes(tool) ? `${tool} ${packages[tool]}` : tool;
  const others = names.filter((name) => name !== tool).map((name) => `${name} ${packages[name]}`);
  return others.length ? `${own} (${others.join(", ")})` : own;
}

function commandsTable(record: ArchitectureRecord): string {
  // The other rows are the backend's; in a full-stack project verify covers both sides.
  const purposes = record.frontend !== null && verifyChecksFrontend(record.praxisVersion)
    ? { ...COMMAND_PURPOSES, verify: "Format, lint, type check, architecture, contracts, doctor, tests, the frontend's own lint, type check and tests, and runtime probes: run before you finish" }
    : COMMAND_PURPOSES;
  return table(
    ["Command", "What it does"],
    Object.keys(record.commands).map((name) => [code(record.commands[name]), purposes[name] ?? "See README.md"]),
  );
}

function generatorsTable(record: ArchitectureRecord): string {
  if (!record.generators.length) return "This stack has no generators.";
  return table(
    ["Command", "Writes"],
    record.generators.map((id) => [code(generatorCommand(record, id)), generatorDescriptor(record, id)?.writes ?? id]),
  );
}

function layersTable(record: ArchitectureRecord): string {
  return table(
    ["Layer", "Paths", "May import"],
    record.layers.map((layer) => [code(layer.id), layer.paths.map(code).join(", "), describeMayImport(record, layer)]),
  );
}

/**
 * Rules every record states, derived from its machine-readable fields, as the ones a check
 * enforces and the ones nothing does: Supabase has no import checker, the files of a Go
 * package do not import each other, and Convex's ESLint rules cover _shared/ but not
 * schema.ts or crons.ts.
 */
function moduleRules(record: ArchitectureRecord): { checked: string[]; guidance: string[]; all: string[] } {
  const rules = record.moduleRules;
  const kind = backendKind(record);
  const lines: string[] = [];
  const guidance: string[] = [];
  const root = code(`${rules.root}/<feature>/`);
  lines.push(`Each feature lives in ${root}${rules.publicEntry ? ` and has its own ${code(rules.publicEntry)}` : ""}.`);
  const layer = layerById(record, rules.layer);
  const crossFeature = layer ? layer.mayImport.includes(`${rules.layer}:public`) : false;
  if (!crossFeature) {
    lines.push("A feature never imports another feature's files.");
    if (kind === "supabase") guidance.push(lines[lines.length - 1]);
  } else if (rules.publicFiles.length) {
    lines.push(`Another feature is imported only through ${list(rules.publicFiles.map(code))}; never its ${either(rules.internal.map(code))}.`);
  } else {
    lines.push(`Another feature is used only through its exported API${checksPassedDatabase(record.praxisVersion) ? "" : "; keep repository types unexported"}.`);
  }
  if (rules.flow.length > 1) {
    const stages = rules.flow.map((stage) => stage.map(code).join(" / ")).join(" → ");
    lines.push(`Call order inside a feature: ${stages}. A file imports only the next stage, never an earlier one and never one further down.`);
    if (kind === "supabase" || kind === "gin") guidance.push(lines[lines.length - 1]);
  }
  if (rules.dataAccess) {
    lines.push(`Data access (${list(rules.dataAccess.targets.map(code))}) happens only in ${list(rules.dataAccess.allowedIn.map(code))}.`);
  }
  lines.push(`Every feature has a test (${list(rules.tests.map(code))}).`);
  lines.push(`Only ${list(record.envAccess.map(code))} read the environment; everything else receives config.`);
  const consumers = record.layers.filter((item) => item.id !== rules.layer && !item.mayImport.includes("*") && !item.mayImport.some((target) => target.replace(/:public$/, "") === rules.layer));
  if (consumers.length) {
    lines.push(`${list(consumers.map((item) => code(item.id)))} never import from ${code(rules.layer)}.`);
    if (record.architecture === "serverless") guidance.push(lines[lines.length - 1]);
  }
  if (record.contracts.openapi) {
    lines.push(`Every route appears in ${code(record.contracts.openapi)} and every path there exists in the router (the contract test enforces it).`);
  }
  return { checked: lines.filter((line) => !guidance.includes(line)), guidance, all: lines };
}

/** Every rule of moduleRules, in order. */
export function moduleRuleLines(record: ArchitectureRecord): string[] {
  return moduleRules(record).all;
}

/** The stack's own rules, in this project's words. */
const ruleLines = (record: ArchitectureRecord): string[] => STACK_DESCRIPTORS[backendKind(record)].rules.map((rule) => withMigrationTool(rule, record));

/** Django: the text above is written for PDM, and a project may use another tool. */
const forTool = (record: ArchitectureRecord, text: string): string => (record.architecture === "server" ? forPythonTool(text, record.pythonTool) : text);

/** The files at old addresses that an adopted Django project keeps. */
const legacyRules = (record: ArchitectureRecord): string[] => (record.architecture === "server" && record.legacyModules?.length
  ? [`${list(record.legacyModules.map(code))} only import from the new place: an applied migration, a host's start command or DJANGO_SETTINGS_MODULE names the old one. Keep them, and write no code there.`]
  : []);

/** The stack's own rules, as the ones a check enforces and the ones that are guidance. */
function stackRules(record: ArchitectureRecord): { checked: string[]; guidance: string[] } {
  const { checkedRules } = STACK_DESCRIPTORS[backendKind(record)];
  const rules = ruleLines(record);
  return {
    checked: rules.filter((_, index) => checkedRules.includes(index)),
    guidance: [
      ...rules.filter((_, index) => !checkedRules.includes(index)),
      ...(backendKind(record) === "gin" ? ["Keep repository types unexported."] : []),
    ],
  };
}

const numbered = (rules: string[]) => rules.map((rule, index) => `${index + 1}. ${rule}`).join("\n");

const CHECKED = "A check fails when one of these is broken:";
const GUIDANCE = "Guidance: no check enforces these in full, so keep to them yourself:";

function contractsTable(record: ArchitectureRecord): string {
  return table(["Contract", "Path"], Object.keys(record.contracts).map((kind) => [kind, code(record.contracts[kind])]));
}

function anchorsTable(record: ArchitectureRecord): string {
  const files = Object.keys(record.anchors);
  if (!files.length) return "This stack has no anchors.";
  return table(
    ["File", "Anchors"],
    files.map((file) => [code(file), record.anchors[file].map((name) => code(`@praxis:${name}`)).join(", ")]),
  );
}

function enforcementLines(record: ArchitectureRecord): string[] {
  const { enforcement } = record;
  const newer = checksPassedDatabase(record.praxisVersion);
  const kind = backendKind(record);
  const adds = newer && (kind === "express" || kind === "gin") ? "checks the same imports without the tool, and adds what the tools cannot see" : "adds the checks the tools cannot do";
  const database = newer && record.architecture === "server" && record.moduleRules.dataAccess
    ? `the database used outside ${list(record.moduleRules.dataAccess.allowedIn.map(code))}, also when it is passed in as an argument, `
    : "";
  return [
    `${toolWithVersions(record)} checks the layer rules; config: ${code(projectPath(record, enforcement.config))}, written from ${code(ARCHITECTURE_RECORD_FILE)}. Run ${code(enforcement.command)}.`,
    `${code(`${praxis(record)} doctor --architecture`)} ${adds}: ${database}environment reads outside config, features without a public entry or a test, missing anchors${record.architecture === "serverless" ? (backendKind(record) === "supabase" ? ", tables without row level security, verify_jwt = false functions without a verifier, the service-role key in frontend code, generated types missing a table, migrations without a header (a warning)" : ", public functions without an @praxis:auth marker, the helper it names or args and returns validators, and the database (ctx.db) outside handler.ts") : ""}, and files outside every layer (a warning).${newer ? " It also notes a function that looks copied from another feature; that never fails." : ""}`,
    "A violation fails CI with the rule, the file, the line and the fix.",
  ];
}

// ---------------------------------------------------------------------------
// AGENTS.md
// ---------------------------------------------------------------------------

export function renderAgentsMd(record: ArchitectureRecord, options: RenderOptions = {}): string {
  const descriptor = STACK_DESCRIPTORS[backendKind(record)];
  const notes = record.folderNotes.map((note) => `${code(projectPath(record, note.path))}: ${note.layer} layer`);
  const { folder } = record;
  return forTool(record, document([
    title("AGENTS.md", options),
    `Instructions for coding agents (and people) working in ${folder ? code(`${folder}/`) : "this repository"}. Praxis ${record.praxisVersion} wrote this file from ${code(ARCHITECTURE_RECORD_FILE)}, the machine-readable architecture record. ${code(`${praxis(record)} sync`)} rewrites it when the record changes and leaves it alone once you edit it by hand (${code(`${praxis(record)} sync --force`)} rewrites it anyway). ${code("ARCHITECTURE.md")} explains the layout.`,
    mentionsHowToWork(record.praxisVersion) && howToWork(record.praxisVersion),
    !mentionsHowToWork(record.praxisVersion) && "## Before you finish",
    !mentionsHowToWork(record.praxisVersion) && bullets([
      `Run ${code(record.commands.verify)} and fix every finding; each one names the rule, the file, the line and the fix.`,
      "Add structure with a generator (below), then edit the code it writes. Never hand-roll what a generator covers.",
      `Unsure where a file goes or what it may import? Run ${code(`${praxis(record)} explain <path>`)} (add ${code("--json")} for a machine-readable answer).`,
      `${code(`${praxis(record)} status`)} shows drift, stale agent files and the command to run next.`,
    ]),
    "## Stack",
    bullets(stackLines(record)),
    "## Commands",
    `Run these ${folder ? `in ${code(`${folder}/`)}, this project's folder in the repository` : "from the repository root"}.\n\n${commandsTable(record)}`,
    "## Generators",
    generatorsTable(record),
    mentionsMcpConfig(record.praxisVersion) && "## MCP servers",
    mentionsMcpConfig(record.praxisVersion) && `${code(MCP_CONFIG_FILE)} registers two servers for your agent: ${code(DOCS_MCP_NAME)} (the Praxis documentation, read-only) and ${code("praxiflow")} (the commands in this file as tools, pinned to Praxis ${record.praxisVersion}).${folder ? ` An agent opened at the repository's root does not read this file: register them there too, and pass ${code(`"project": "${folder}"`)} to the ${code("praxiflow")} tools.` : ""}`,
    mentionsAgentConfigs(record.praxisVersion) && `${otherAgentConfigs(code)} register the same two.`,
    "## Layers",
    [backendFolderNote(record), layersTable(record), `A file belongs to the first layer whose paths match it. Details for each layer: ${code("ARCHITECTURE.md")}.`]
      .filter(Boolean)
      .join("\n\n"),
    "## Rules",
    ...(checksPassedDatabase(record.praxisVersion)
      ? [CHECKED, bullets([...moduleRules(record).checked, ...stackRules(record).checked, ...legacyRules(record)]), GUIDANCE, bullets([...moduleRules(record).guidance, ...stackRules(record).guidance])]
      : [bullets([...moduleRuleLines(record), ...ruleLines(record)])]),
    "## Contracts",
    contractsTable(record),
    "## Praxis anchors",
    `Generators and ${code("praxiflow add")} insert code at these ${code("@praxis:")} comments. Keep them; ${code("doctor --architecture")} fails when one is missing.\n\n${anchorsTable(record)}`,
    "## Enforcement",
    bullets(enforcementLines(record)),
    "## Folder notes",
    notes.length ? `Each of these folders has a ${code("README.md")} saying what belongs there:\n\n${bullets(notes)}` : "This project has no folder notes.",
    // foundation.design comes with every frontend (config/resolver.ts).
    record.frontend !== null && options.designKit !== false && designKitSection(record.frontend),
    record.frontend !== null && options.designKit !== false && templateChangeSection(record.praxisVersion, record.frontend),
    "## Changing the architecture",
    bullets([
      `Change ${code(ARCHITECTURE_RECORD_FILE)} deliberately, then run ${code(`${praxis(record)} sync`)} to rewrite these files and the enforcement config.`,
      `Record why in ${code(`${DECISIONS_DIRECTORY}/`)}: copy ${code(DECISION_TEMPLATE_FILE)} to the next number.`,
    ]),
  ]));
}

// ---------------------------------------------------------------------------
// ARCHITECTURE.md
// ---------------------------------------------------------------------------

function layerSection(record: ArchitectureRecord, layer: ArchitectureLayer): string {
  const knowledge = layerKnowledge(record, layer.id);
  const importers = importersOf(record, layer.id).map((item) => (item.access === "public" ? `${item.layer} (public entry only)` : item.layer));
  const lines = [
    `Paths: ${layer.paths.map(code).join(", ")}`,
    `May import: ${describeMayImport(record, layer)}`,
    `Imported by: ${importers.length ? importers.join(", ") : "nothing"}`,
  ];
  if (layer.generators.length) lines.push(`Generators: ${layer.generators.map((id) => code(generatorCommand(record, id))).join(", ")}`);
  const sections = [`### Layer \`${layer.id}\``, layer.description, bullets(lines)];
  if (knowledge?.belongs.length) sections.push(`Belongs here:\n\n${bullets(knowledge.belongs)}`);
  if (knowledge?.avoid.length) sections.push(`Does not belong here:\n\n${bullets(knowledge.avoid)}`);
  return sections.join("\n\n");
}

export function renderArchitectureMd(record: ArchitectureRecord, options: RenderOptions = {}): string {
  const kind = backendKind(record);
  const descriptor = STACK_DESCRIPTORS[kind];
  const serverless = record.architecture === "serverless";
  const intro = serverless
    ? `${SERVERLESS_LAYOUT_STATEMENT}\n\nThis project's backend is ${backendName(record)}. ${code(ARCHITECTURE_RECORD_FILE)} records the layers and rules below; Praxis ${record.praxisVersion} wrote this file from it.`
    : `This project's backend is ${backendName(record)}, built on Praxis's server layout: one composition root, typed config, platform adapters, an HTTP layer, and feature modules that own their transport, logic and data access. Django, Express and Gin share this contract in their own idioms. ${code(ARCHITECTURE_RECORD_FILE)} records the layers and rules below; Praxis ${record.praxisVersion} wrote this file from it.`;
  return forTool(record, document([
    title("Architecture", options),
    intro,
    "## Layout",
    [backendFolderNote(record), fence("text", descriptor.tree.map((line) => withMigrationTool(line, record)))].filter(Boolean).join("\n\n"),
    serverless && "## The platform model",
    serverless && SERVERLESS_MODEL[kind as "convex" | "supabase"].map((rule, index) => `${index + 1}. ${rule}`).join("\n"),
    "## Layers",
    `A file belongs to the first layer whose paths match it. A layer may always import its own files.\n\n${layersTable(record)}`,
    ...record.layers.map((layer) => layerSection(record, layer)),
    "## Dependency rules",
    ...(checksPassedDatabase(record.praxisVersion)
      ? [CHECKED, numbered(moduleRules(record).checked), moduleRules(record).guidance.length > 0 && GUIDANCE, moduleRules(record).guidance.length > 0 && bullets(moduleRules(record).guidance)]
      : [numbered(moduleRuleLines(record))]),
    "## Stack conventions",
    ...(checksPassedDatabase(record.praxisVersion)
      ? [stackRules(record).checked.length > 0 && CHECKED, stackRules(record).checked.length > 0 && bullets(stackRules(record).checked), GUIDANCE, bullets(stackRules(record).guidance)]
      : [bullets(ruleLines(record))]),
    "## Contracts",
    contractsTable(record),
    "## Anchors",
    anchorsTable(record),
    "## Capabilities",
    record.capabilities.length ? bullets(record.capabilities.map(code)) : "No operational capabilities are selected.",
    "## Enforcement",
    bullets(enforcementLines(record)),
    "## Decisions",
    `Why the project is built this way: ${code(FIRST_DECISION_FILE)} and the records after it.`,
  ]));
}

// ---------------------------------------------------------------------------
// CLAUDE.md
// ---------------------------------------------------------------------------

export function renderClaudeMd(record: ArchitectureRecord, options: RenderOptions = {}): string {
  return document([
    "Read @AGENTS.md before changing this project: it has the commands, the generators and the layer rules CI enforces. ARCHITECTURE.md explains the layout.",
    mentionsHowToWork(record.praxisVersion)
      ? `Follow "How to work here" in AGENTS.md by default: read docs/PRD.md if it exists, and run ${code(`${record.commands.verify} --fast`)} when a feature is done.`
      : `Before you finish, run ${code(record.commands.verify)} and fix every finding.`,
    record.frontend !== null && options.designKit !== false && designKitClaudeLines(record.frontend),
  ]);
}

// ---------------------------------------------------------------------------
// Folder notes
// ---------------------------------------------------------------------------

/** Folder notes keyed by project-relative path. */
export function renderFolderNotes(record: ArchitectureRecord): Record<string, string> {
  const notes: Record<string, string> = {};
  for (const note of record.folderNotes) notes[projectPath(record, note.path)] = renderFolderNote(record, note);
  return notes;
}

export function renderFolderNote(record: ArchitectureRecord, note: FolderNote): string {
  const layer = layerById(record, note.layer);
  const folder = note.path.includes("/") ? note.path.slice(0, note.path.lastIndexOf("/")) : ".";
  const heading = `# ${projectPath(record, folder)}/ — ${note.layer} layer`;
  if (!layer) {
    return document([heading, `The ${code(note.layer)} layer is not declared in ${code(ARCHITECTURE_RECORD_FILE)}. Run ${code(`${praxis(record)} sync`)}.`]);
  }
  const knowledge = layerKnowledge(record, layer.id);
  const importers = importersOf(record, layer.id).map((item) => (item.access === "public" ? `${item.layer} (public entry only)` : item.layer));
  const generators = layer.generators.map((id) => code(generatorCommand(record, id)));
  return forTool(record, document([
    heading,
    layer.description,
    knowledge?.belongs.length ? `Belongs here:\n\n${bullets(knowledge.belongs)}` : undefined,
    knowledge?.avoid.length ? `Does not belong here:\n\n${bullets(knowledge.avoid)}` : undefined,
    "Imports and generators:",
    bullets([
      `May import: ${describeMayImport(record, layer)}`,
      `Imported by: ${importers.length ? importers.join(", ") : "nothing"}`,
      generators.length ? `Generators: ${generators.join(", ")}` : "No generator writes here; follow the patterns of the files beside this note.",
    ]),
    `Run ${code(`${praxis(record)} explain <path>`)} for the rules of any file. Praxis wrote this note from ${code(ARCHITECTURE_RECORD_FILE)}; ${code("praxiflow sync")} keeps it current. Details: ${code(layerDocAnchor(layer.id))}.`,
  ]));
}

// ---------------------------------------------------------------------------
// Decision records (spec 10.6)
// ---------------------------------------------------------------------------

export interface DecisionReason {
  /** What was chosen, e.g. "Background jobs". */
  choice: string;
  /** Why, as the plan screen gave it, e.g. "Needed by email tasks". */
  reason: string;
}

export interface DecisionRecordOptions extends RenderOptions {
  /** ISO date (YYYY-MM-DD) the decision was made. Passed in so the output is deterministic. */
  date: string;
  /** The plan screen's reasons. */
  reasons: readonly DecisionReason[];
}

export function renderDecisionRecord(record: ArchitectureRecord, options: DecisionRecordOptions): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(options.date)) {
    throw new Error(`Decision date "${options.date}" must be an ISO date such as 2026-12-21.`);
  }
  const subject = options.projectName ? code(options.projectName) : "This project";
  const reasons = options.reasons.length
    ? table(["Choice", "Why"], options.reasons.map((item) => [item.choice, item.reason]))
    : "No reasons were recorded at generation.";
  return document([
    `# 0001. Architecture${options.projectName ? ` of ${options.projectName}` : ""}`,
    bullets(["Status: accepted", `Date: ${options.date}`, `Recorded by: Praxis ${record.praxisVersion}, at generation`]),
    "## Context",
    `${subject} needed one deliberate backend architecture that people and coding agents build inside, instead of a new choice on every change, and the operational baseline production needs from the first commit.`,
    "## Decision",
    bullets([
      `Architecture: ${architectureLine(record)}${record.root ? `, in ${code(`${record.root}/`)}` : ""}`,
      `Layers: ${record.layers.map((layer) => code(layer.id)).join(", ")} (see ${code("ARCHITECTURE.md")})`,
      `Capabilities: ${record.capabilities.length ? record.capabilities.map(code).join(", ") : "none"}`,
      ...dependencyLines(record).map((line) => line.replace(/; do not add .*$/, "").replace(/\.$/, "")),
      `Enforcement: ${record.enforcement.tool}, configured in ${code(projectPath(record, record.enforcement.config))}`,
    ]),
    "## Reasons",
    reasons,
    "## Consequences",
    bullets([
      `The layer rules are enforced in CI by ${record.enforcement.tool} and ${code("praxiflow doctor --architecture")}; a violation fails with the rule, the file, the line and the fix.`,
      "New features go through the generators, so every feature has the same shape and its tests.",
      `Changing the architecture means editing ${code(ARCHITECTURE_RECORD_FILE)}, running ${code("praxiflow sync")}, and adding a decision record here (copy ${code("template.md")} to the next number).`,
    ]),
  ]);
}

/** A decision record file after 0001: NNNN-<slug>.md. */
export const DECISION_FILE = /^(\d{4})-[a-z0-9][a-z0-9-]*\.md$/;

export interface ChangeDecisionOptions {
  /** The Praxis version that made the change. */
  praxisVersion: string;
  /** The record's number, 2 or more. */
  number: number;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  /** The command that made the change, e.g. "praxiflow add capability.sentry". */
  command: string;
  /** The module the command added, e.g. "capability.sentry". */
  module: string;
  /** Capabilities before and after the change, as the architecture record lists them. */
  capabilitiesBefore: readonly string[];
  capabilitiesAfter: readonly string[];
  /** Modules the project gained (template folders), including implied ones. */
  modulesAdded: readonly string[];
  /** Variables the change added, by .env.example file. */
  environment: ReadonlyArray<{ file: string; keys: readonly string[] }>;
}

/** The file name of a later decision record: 0002-add-capability-sentry.md. */
export function changeDecisionFile(number: number, module: string): string {
  const slug = `add-${module}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${DECISIONS_DIRECTORY}/${String(number).padStart(4, "0")}-${slug}.md`;
}

/**
 * The record praxiflow add appends when it changes the architecture (spec
 * 10.6). 0001 keeps the architecture as it was generated; each later change
 * gets its own record, so the history stays readable. The reasons are left
 * for the person or agent who made the change to write.
 */
export function renderChangeDecisionRecord(options: ChangeDecisionOptions): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(options.date)) {
    throw new Error(`Decision date "${options.date}" must be an ISO date such as 2026-12-21.`);
  }
  if (!Number.isInteger(options.number) || options.number < 2 || options.number > 9999) {
    throw new Error(`Decision number ${options.number} must be between 2 and 9999.`);
  }
  const number = String(options.number).padStart(4, "0");
  const gained = options.capabilitiesAfter.filter((item) => !options.capabilitiesBefore.includes(item));
  const environment = options.environment
    .filter((entry) => entry.keys.length > 0)
    .map((entry) => `${entry.keys.map(code).join(", ")} (${code(entry.file)})`);
  return document([
    `# ${number}. Add ${options.module}`,
    bullets(["Status: accepted", `Date: ${options.date}`, `Recorded by: Praxis ${options.praxisVersion}, ${code(options.command)}`]),
    "## Context",
    `The architecture recorded in ${code("0001-architecture.md")} changed after generation. This record describes the change, so 0001 keeps the architecture as it was chosen.`,
    "## Decision",
    bullets([
      `Added: ${code(options.module)}`,
      `Capabilities gained: ${gained.length ? gained.map(code).join(", ") : "none"}`,
      `Capabilities now: ${options.capabilitiesAfter.length ? options.capabilitiesAfter.map(code).join(", ") : "none"}`,
      `Modules gained: ${options.modulesAdded.length ? options.modulesAdded.map(code).join(", ") : "none"}`,
      `New environment variables: ${environment.length ? environment.join("; ") : "none"}`,
    ]),
    "## Reasons",
    "Not recorded by praxiflow add. Write why the project needs this change, and the alternatives you considered.",
    "## Consequences",
    bullets([
      `${code(ARCHITECTURE_RECORD_FILE)}, the agent files and the enforcement config describe the new architecture; ${code("praxiflow sync")} keeps them current.`,
      `Set the new environment variables wherever the project runs, then check the change with ${code("praxiflow verify")}.`,
    ]),
  ]);
}

/** The template for later decision records. */
export function renderDecisionTemplate(): string {
  return document([
    "# NNNN. Title of the decision",
    bullets(["Status: proposed | accepted | superseded by NNNN", "Date: YYYY-MM-DD"]),
    "## Context",
    "What forces the decision: the problem, the constraints, what is true today.",
    "## Decision",
    `What changes. Name the layers, capabilities or rules, and the change to ${code(ARCHITECTURE_RECORD_FILE)} if there is one.`,
    "## Reasons",
    "Why this option and not the alternatives you considered.",
    "## Consequences",
    `What becomes easier or harder, and what has to happen next (for example, run ${code("praxiflow sync")}).`,
  ]);
}

// ---------------------------------------------------------------------------
// Everything at once
// ---------------------------------------------------------------------------

export interface FoundationDocsOptions extends RenderOptions {
  decision: { date: string; reasons: readonly DecisionReason[] };
}

/**
 * The record and every agent file, keyed by project-relative path. The
 * enforcement config is separate (see enforcementFiles), because Django's
 * lives inside pyproject.toml.
 */
export function renderFoundationDocs(record: ArchitectureRecord, options: FoundationDocsOptions): Record<string, string> {
  const files: Record<string, string> = {
    "AGENTS.md": renderAgentsMd(record, options),
    "ARCHITECTURE.md": renderArchitectureMd(record, options),
    "CLAUDE.md": renderClaudeMd(record, options),
    [FIRST_DECISION_FILE]: renderDecisionRecord(record, { ...options, ...options.decision }),
    [DECISION_TEMPLATE_FILE]: renderDecisionTemplate(),
  };
  const notes = renderFolderNotes(record);
  for (const path of Object.keys(notes).sort()) files[path] = notes[path];
  return files;
}

