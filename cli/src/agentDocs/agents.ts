import { DOCS_MCP_NAME, MCP_CONFIG_FILE, howToWorkFrontend, mentionsAgentConfigs, mentionsMcpConfig, otherAgentConfigs, templateChangeSection } from "./agentSetup";
import { CI_WORKFLOW, runScript } from "./commands";
import { backendDirectory, frontendDirectory, RenderContext, stackLines } from "./context";
import { RuleSection, STACK_RULES } from "./knowledge";
import { DESIGN_KIT_PROBE, designKitSection } from "./designKit";
import { bullets, code, document, fence, table } from "./markdown";
import { joinPath } from "./project";
import { modulesAddableTo } from "../lifecycle/modules";

export function renderAgents(context: RenderContext): string {
  const { config } = context;
  return document([
    `# AGENTS.md — ${config.name}`,
    `Instructions for coding agents (and people) working in this repository. ${code("ARCHITECTURE.md")} explains how the project is put together; this file says how to work in it. Praxis ${context.praxisVersion} generated both from ${code("praxis.config.json")} and does not update them afterwards: when you change a command, the layout or a rule, update this file in the same change.`,
    howToWorkFrontend(context.praxisVersion),
    "## Stack",
    bullets(stackLines(context)),
    "## Commands",
    commands(context),
    checks(context),
    apiContract(context),
    "## Rules CI does not enforce",
    unenforcedRules(context),
    "## Praxis anchors",
    anchors(context),
    supabase(context),
    designKit(context),
    templateChange(context),
    "## Changing the foundation",
    changingTheFoundation(context),
    "## Regenerating",
    regenerating(context),
  ]);
}

/** foundation.design's pointers, when the project has the kit (every project with a frontend). */
function designKit(context: RenderContext): string | undefined {
  const frontend = frontendDirectory(context.config);
  if (frontend === undefined || !context.project.files.has(DESIGN_KIT_PROBE)) return undefined;
  return designKitSection(frontend);
}

function templateChange(context: RenderContext): string | false {
  const frontend = frontendDirectory(context.config);
  return frontend !== undefined && templateChangeSection(context.praxisVersion, frontend);
}

function commands(context: RenderContext): string {
  const intro = context.config.projectType === "fullstack"
    ? "Run commands from the repository root; commands for one package start with cd."
    : "Run commands from the repository root.";
  const groups = context.commands
    .filter((group) => group.commands.length > 0)
    .map((group) => `### ${group.title}\n\n${table(
      ["Command", "What it does"],
      group.commands.map((item) => [code(item.command), item.purpose]),
    )}`);
  const notes: string[] = [];
  for (const item of context.packages) {
    if (item.scripts.postinstall) {
      notes.push(`Installing runs ${code(joinPath(item.directory, "package.json"))}'s postinstall script (${code(item.scripts.postinstall)}) automatically.`);
    }
  }
  return [intro, ...groups, ...(notes.length ? [bullets(notes)] : [])].join("\n\n");
}

function checks(context: RenderContext): string {
  const { project } = context;
  const lines: string[] = [];
  if (context.checks.length) {
    const workflow = project.text(CI_WORKFLOW) ?? "";
    const trigger = /pull_request/.test(workflow) && /branches: \[main\]/.test(workflow)
      ? "on every pull request and every push to main"
      : "on every run";
    const local = context.checks.filter((check) => check.runnable).map((check) => check.step);
    lines.push(
      "## Before you finish a change",
      `Run the checks CI runs, in this order, and fix every failure before you hand the change back:`,
      fence("sh", local),
      ...servicesNote(context),
      "## Rules enforced by CI",
      `${code(CI_WORKFLOW)} runs ${trigger}. A change that breaks any of these fails the build:`,
      table(["Step", "Enforces"], context.checks.map((check) => [check.runnable ? code(check.step) : check.step, check.enforces])),
    );
    const lint = [...project.files].filter((file) => /(^|\/)eslint\.config\.(js|mjs|cjs|ts)$/.test(file)).sort();
    if (lint.length) {
      lines.push(`ESLint rules live in ${lint.map(code).join(" and ")}. Fix the code rather than disabling a rule; if a rule must change, change it in that file so every agent and person gets the same rule.`);
    }
  }
  const guarded: string[] = [];
  if (project.files.has(".gitignore")) {
    guarded.push(`${code(".gitignore")} keeps ${code(".env")}, dependencies and build output out of Git. Do not force-add ignored files.`);
  }
  if (project.files.has(".github/dependabot.yml")) {
    guarded.push(`${code(".github/dependabot.yml")} opens weekly update pull requests; dependencies are pinned, so add new ones with an exact version.`);
  }
  if (project.files.has(".gitattributes")) {
    guarded.push(`${code(".gitattributes")} keeps line endings LF on every platform.`);
  }
  if (guarded.length) lines.push(`Also in place:\n\n${bullets(guarded)}`);
  return lines.join("\n\n");
}

/** Where `praxiflow client` writes a full-stack frontend's client: beside its own API helper. */
function frontendClientDirectory(config: { frontend?: { framework: string } }): string {
  return config.frontend?.framework === "next" ? "frontend/lib/api-client" : "frontend/src/api";
}

/** The backend's OpenAPI file: how it stays true, and how a frontend gets a typed client from it. */
function apiContract(context: RenderContext): string | undefined {
  const { config, project } = context;
  const backend = backendDirectory(config);
  if (backend === undefined) return undefined;
  const schema = joinPath(backend, "openapi/openapi.yaml");
  if (!project.files.has(schema)) return undefined;
  const praxis = `npx praxiflow@${context.praxisVersion}`;
  if (config.projectType === "pro-backend") {
    const upkeep = config.pro.stack === "python-django"
      ? `drf-spectacular generates ${code(schema)} from the views. After changing a view, serializer or URL, run ${code("pdm run schema")} and commit the file; CI's ${code("pdm run schema-check")} fails when the file is out of date or drf-spectacular reports a warning. When drf-spectacular cannot infer a view's request or response, describe it with ${code("@extend_schema")} rather than leaving the warning.`
      : `${code(schema)} is written by hand. When you add, change or remove a route in ${code("internal/httpserver")}, change its operation in the same change: ${code("TestOpenAPIDescribesEveryRoute")} fails when the routes the router registers and the paths in the file disagree.`;
    return [
      "## API contract",
      `${code(schema)} describes every route this API serves; it is the contract frontends build against. ${upkeep}`,
      `A Praxis frontend (or any TypeScript frontend) gets a typed, dependency-free client from it. Run this from the folder that holds both projects, with the frontend in a folder named frontend:`,
      fence("sh", [`${praxis} client ${config.name}/${schema} --out frontend/src/api`]),
      "Regenerate the client whenever the contract changes.",
    ].join("\n\n");
  }
  const test = [...project.files].find((file) => file === joinPath(backend, "test/openapi.test.ts") || file === joinPath(backend, "test/openapi.test.js"));
  const upkeep = `It is written by hand. When you add, change or remove a route, change its operation in the same change${test ? `: ${code(test)} imports the app with START_SERVER=false and fails when the routes Express registers and the paths in the file disagree` : ""}. Describe each status code the route really sends, with the body it sends.`;
  const lines = ["## API contract", `${code(schema)} describes every route this API serves (OpenAPI 3.1); it is the contract frontends build against. ${upkeep}`];
  if (config.projectType === "fullstack" && config.frontend) {
    lines.push(
      config.language === "typescript"
        ? "The frontend gets a typed, dependency-free client from it. Run this from the repository root:"
        : "A TypeScript frontend gets a typed, dependency-free client from it (the client is a TypeScript file). Run this from the repository root:",
      fence("sh", [`${praxis} client ${schema} --out ${frontendClientDirectory(config)}`]),
    );
  } else {
    lines.push(
      "A Praxis frontend (or any TypeScript frontend) gets a typed, dependency-free client from it. Run this from the folder that holds both projects, with the frontend in a folder named frontend:",
      fence("sh", [`${praxis} client ${config.name}/${schema} --out frontend/src/api`]),
    );
  }
  lines.push("Regenerate the client whenever the contract changes.");
  return lines.join("\n\n");
}

function unenforcedRules(context: RenderContext): string {
  const { config, project } = context;
  const sections: Array<[RuleSection | string, readonly string[]]> = [];
  if (frontendDirectory(config) !== undefined) sections.push(["Standard frontend", STACK_RULES["Standard frontend"]]);
  if (config.projectType !== "pro-backend" && config.backend) sections.push(["Standard Express", STACK_RULES["Standard Express"]]);
  if (config.projectType === "pro-backend") {
    const key = config.pro.stack === "python-django" ? "Django/DRF" : "Go/Gin";
    sections.push([key, STACK_RULES[key]]);
  }
  if (config.projectType === "fullstack") sections.push(["Full-stack workspace", STACK_RULES["Full-stack workspace"]]);

  const layers = [
    project.files.has("docker-compose.yml"),
    project.directories.has("k8s"),
    project.directories.has("infra/terraform"),
  ];
  if (layers.some(Boolean)) {
    const [compose, kubernetes, terraform, crossing] = STACK_RULES.Infrastructure;
    const rules: string[] = [];
    if (layers[0]) rules.push(compose);
    if (layers[1]) rules.push(kubernetes);
    if (layers[2]) rules.push(terraform);
    rules.push(crossing);
    sections.push(["Infrastructure", rules]);
  }

  const moduleRules = moduleSpecificRules(context);
  if (moduleRules.length) sections.push(["Selected modules", moduleRules]);

  return [
    "No tool checks these. They are the conventions the generated code already follows; keep to them so the next change looks like the last one.",
    ...sections.map(([title, rules]) => `### ${title}\n\n${bullets([...rules])}`),
  ].join("\n\n");
}

function moduleSpecificRules(context: RenderContext): string[] {
  const { config, project } = context;
  if (config.projectType === "pro-backend" || !config.backend) return [];
  const backend = backendDirectory(config) ?? "";
  const pm = config.packageManager;
  const rules: string[] = [];
  const schema = joinPath(backend, "prisma/schema.prisma");
  if (config.backend.database === "postgres" && project.files.has(schema)) {
    rules.push(`Change the database schema only in ${code(schema)}, then create a migration with ${code(runScript(pm, "db:migrate", backend))} and commit ${code(joinPath(backend, "prisma/migrations/"))}. Deployments apply them with ${code(runScript(pm, "db:deploy", backend))}.`);
  }
  if (config.backend.database === "mongo" && project.files.has(schema)) {
    rules.push(`Change the database schema only in ${code(schema)} and apply it with ${code(runScript(pm, "db:push", backend))}; Prisma has no migrations for MongoDB.`);
  }
  const requireAuth = ["src/auth/require-auth.ts", "src/auth/require-auth.js"]
    .map((file) => joinPath(backend, file))
    .find((file) => project.files.has(file));
  if (requireAuth) {
    rules.push(`Protect every route that serves user data with the requireAuth middleware from ${code(requireAuth)}; it puts the verified user on response.locals.user.`);
  }
  if (config.backend.auth === "self-hosted") {
    rules.push("JWT_SECRET must be at least 32 characters; startup stops before connecting to anything when it is missing or short.");
  }
  const cache = ["src/lib/cache.ts", "src/lib/cache.js"].map((file) => joinPath(backend, file)).find((file) => project.files.has(file));
  if (cache) {
    rules.push(`Use the shared cache client from ${code(cache)}; do not open a client per request.`);
  }
  return rules;
}

function anchors(context: RenderContext): string {
  const uses = context.anchors;
  if (uses.length === 0) {
    return "This project has no @praxis: anchors: no Praxis module patches its files.";
  }
  const rows = uses.map((use) => [
    `${code(use.file)} line ${use.line}`,
    code(`@praxis:${use.name}`),
    use.purpose,
    use.patchedBy.length
      ? `Yes: ${use.patchedBy.map((id) => context.modules.includes(id) ? `${id} (in this project)` : id).join(", ")}`
      : "No: no Praxis module patches it",
  ]);
  return [
    "Comments containing @praxis: mark the points where Praxis modules insert code into a file. Each module's patch looks for its anchor text and adds its code next to it, keeping the anchor so the next module can do the same.",
    bullets([
      "Load-bearing anchors (Yes below) are what Praxis modules patch, for modules already in this project and for those that could be added to it. Keep the comment line, keep exactly one copy of it per file, and do not move code across it: a missing anchor stops the patch, and a duplicated one is rejected as ambiguous.",
      "Anchors marked No are not patched by any module for this stack today. Removing one breaks nothing, but leaving it costs nothing.",
      "Put your own code anywhere in the file; the anchors only reserve insertion points.",
    ]),
    table(["Where", "Anchor", "What goes there", "Load-bearing"], rows),
  ].join("\n\n");
}

function supabase(context: RenderContext): string | undefined {
  const { config, project } = context;
  if (config.projectType === "pro-backend" || config.backend?.auth !== "supabase") return undefined;
  const backend = backendDirectory(config) ?? "";
  const frontend = frontendDirectory(config);
  const frontendEnv = frontend !== undefined ? project.text(joinPath(frontend, ".env.example")) ?? "" : "";
  const publicKey = /^(\w*SUPABASE_ANON_KEY)=/m.exec(frontendEnv)?.[1];
  const requireAuth = ["src/auth/require-auth.ts", "src/auth/require-auth.js"]
    .map((file) => joinPath(backend, file))
    .find((file) => project.files.has(file));
  const lines = [
    "## Supabase access rules (RLS)",
    "Supabase serves every table in an exposed schema (public by default) over its Data API to anyone who holds the public key. Row Level Security (RLS) policies are the only thing between that key and your rows, so treat these rules as part of the code:",
    bullets([
      `The backend's SUPABASE_SERVICE_ROLE_KEY bypasses RLS. It stays in ${code(joinPath(backend, ".env"))}, is used only on the server${requireAuth ? ` (${code(requireAuth)} uses it to verify tokens)` : ""}, and never gets a NEXT_PUBLIC_, VITE_ or PUBLIC_ prefix.`,
      publicKey
        ? `The frontend's ${publicKey} is public: it is compiled into the browser bundle. Anything that key can read or write without a policy, anyone can.`
        : "Supabase's anon (publishable) key is public by design: anything it can reach without a policy, anyone can.",
      "Enable RLS on every table you create in an exposed schema, in the same migration that creates it, and add policies that match the real access model.",
      "Combine TO authenticated with an ownership check. TO authenticated alone lets any signed-in user reach every row. Write auth.uid() as (select auth.uid()) so it is evaluated once per query.",
      "UPDATE policies need both USING and WITH CHECK, or a user can move a row to another owner. An UPDATE also needs a SELECT policy, or it silently changes nothing.",
      "Never authorize on user_metadata: users can edit it. Put roles and permissions in app_metadata.",
      "Views bypass RLS unless they are created WITH (security_invoker = true). SECURITY DEFINER functions bypass RLS too; do not add one to get past a permission error.",
      ...(config.backend.database === "postgres"
        ? [`If DATABASE_URL in ${code(joinPath(backend, ".env.example"))} points at the Supabase database, Prisma connects as a role that bypasses RLS (postgres, or the bypassrls role Supabase's Prisma guide creates). Routes that query through Prisma must check ownership themselves, using the user that requireAuth puts on response.locals.user.`]
        : []),
      "Check policies by querying as the anon role and as two different signed-in users, and run the Supabase security advisor after schema changes.",
    ]),
    fence("sql", [
      "alter table public.notes enable row level security;",
      "",
      "create policy \"owners read their notes\" on public.notes",
      "  for select to authenticated",
      "  using ((select auth.uid()) = user_id);",
      "",
      "create policy \"owners update their notes\" on public.notes",
      "  for update to authenticated",
      "  using ((select auth.uid()) = user_id)",
      "  with check ((select auth.uid()) = user_id);",
    ]),
  ];
  return lines.join("\n\n");
}

const MODULE_GROUPS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^database\./, "Database"],
  [/^auth\./, "Authentication"],
  [/^cache\./, "Cache"],
  [/^deployment\./, "Deployment"],
  [/^ui\./, "Landing-page template (replaces the starter page; pick one)"],
  [/^pro\.capability\./, "Capabilities"],
  [/^pro\.kubernetes$/, "Kubernetes manifests"],
  [/^pro\.terraform\./, "Terraform (pick one cloud)"],
];

/** Day-two commands, with the modules praxiflow add accepts for this exact project. */
function changingTheFoundation(context: RenderContext): string {
  const { config, project } = context;
  const praxis = `npx praxiflow@${context.praxisVersion}`;
  const openapi = [...project.files].filter((file) => /(^|\/)openapi\.(ya?ml|json)$/.test(file)).sort()[0];
  const ciRunsDoctor = /praxiflow@/.test(project.text(CI_WORKFLOW) ?? "");
  const rows: string[][] = [
    [
      code(`${praxis} add <module> --dry-run`),
      "To add a module listed below as if it had been chosen at create time. Run it with --dry-run first to see every file it would change, then without. Files you have not edited take the new foundation; edited files get the module's wiring at the @praxis: anchors; a conflict stops it before anything is written. It updates praxis.config.json and this file in the same step and installs dependencies unless you pass --no-install.",
    ],
    [
      code(`${praxis} doctor`),
      `After a refactor, a dependency cleanup or before a release: checks that every module's files, @praxis: anchors, wiring, dependencies and environment keys are still in place and that ${code("praxis.config.json")} matches the code. Exits 1 on a problem.${ciRunsDoctor ? " CI runs it too." : ""}`,
    ],
    [
      code(`${praxis} diff --stat`),
      "To see what has changed since generation, file by file (drop --stat for the patches). Lockfiles are listed by name and .env files are never printed.",
    ],
    [
      code(`${praxis} client <openapi> --out <dir>`),
      openapi
        ? `When a TypeScript frontend calls this API: generates a typed fetch client from ${code(openapi)} (run it from the frontend, pointing at this file). Regenerate it whenever the API description changes.`
        : "When this code calls an API described by OpenAPI 3 (for example the openapi/openapi.yaml a Praxis API ships): writes a typed fetch client to <dir>/index.ts. Regenerate it whenever the API description changes.",
    ],
    [
      code(`npx -y praxiflow@${context.praxisVersion} mcp`),
      mentionsMcpConfig(context.praxisVersion)
        ? `To let a coding agent do the same through MCP instead of the shell: ${code(MCP_CONFIG_FILE)} already registers this command as the ${code("praxiflow")} server, beside ${code(DOCS_MCP_NAME)} (the Praxis documentation, read-only).${mentionsAgentConfigs(context.praxisVersion) ? ` ${otherAgentConfigs(code)} register the same two.` : ""} Call add_module, doctor and diff with this folder as project.`
        : "To let a coding agent do the same through MCP instead of the shell: register this command as a stdio MCP server, then call add_module, doctor and diff with this folder as project.",
    ],
  ];

  const addable = modulesAddableTo(config);
  const groups = new Map<string, string[]>();
  for (const module of addable) {
    const group = MODULE_GROUPS.find(([pattern]) => pattern.test(module.id))?.[1] ?? "Other";
    const label = module.needsCloud ? `${code(module.id)} (with --cloud aws, azure or gcp: it implies Terraform)` : code(module.id);
    groups.set(group, [...(groups.get(group) ?? []), label]);
  }
  const modules = addable.length
    ? bullets([...groups].map(([group, ids]) => `${group}: ${ids.join(", ")}`))
    : "None: every module Praxis offers for this kind of project is already part of it, or would replace one that is.";

  const notes: string[] = [
    `${code("praxis.fingerprints.json")} records the SHA-256 of every file as Praxis wrote it, so doctor and diff can tell this project's edits from template changes in other Praxis versions. Commit it and do not edit it; add keeps it up to date.`,
  ];
  if (ciRunsDoctor) {
    notes.push(
      `${code(CI_WORKFLOW)} runs doctor with the Praxis version recorded in ${code("praxis.config.json")}. Until that version is published on npm, the step prints a notice and passes instead of failing.`,
    );
  }
  if (config.projectType !== "pro-backend" && config.frontend?.framework === "next") {
    const app = frontendDirectory(config) ?? "";
    const blocks = `the Next.js blocks in ${code(joinPath(app, "AGENTS.md"))}`;
    const files = config.language === "typescript"
      ? `${code(joinPath(app, "next-env.d.ts"))}, ${code(joinPath(app, "tsconfig.json"))} and ${blocks}`
      : blocks;
    notes.push(`Next.js rewrites ${files} on next dev and next build. Praxis ships them as Next.js writes them, and doctor and diff ignore those rewrites; commit what Next.js writes.`);
  }

  return [
    `${code("praxis.config.json")} records the modules this project was composed from. Change them with Praxis ${context.praxisVersion}, the version that wrote the project, rather than by copying code from another project. Run these from the repository root:`,
    table(["Command", "When to use it"], rows),
    ...(notes.length ? [bullets(notes)] : []),
    "### Modules you can add",
    `Worked out from Praxis ${context.praxisVersion}'s module and compatibility rules for this project's current configuration. add only adds: replacing a module (for example one cache with another) or changing the project type means generating a new project.`,
    modules,
  ].join("\n\n");
}

function regenerating(context: RenderContext): string {
  const { config } = context;
  return [
    `This project was generated by Praxis ${context.praxisVersion}. ${code("praxis.config.json")} records the choices, that version and the modules it resolved. To regenerate the same foundation, run this from the repository root:`,
    fence("sh", [regenerateCommand(context.praxisVersion, config.name)]),
    "Praxis never writes into an existing folder, so the copy lands beside this one. Compare the two to see what has changed since generation. A different Praxis version may resolve different modules or templates; use the version above for an identical result.",
  ].join("\n\n");
}

export function regenerateCommand(version: string, name: string): string {
  return `npx praxiflow@${version} --config praxis.config.json --out ../${name}-regenerated`;
}

/** Pro checks that touch the database need the Compose backing services. */
function servicesNote(context: RenderContext): string[] {
  if (context.config.projectType !== "pro-backend") return [];
  const up = context.commands
    .flatMap((group) => group.commands)
    .find((item) => /^docker compose up -d --wait /.test(item.command));
  if (!up || !context.checks.some((check) => /migrate|pytest/.test(check.step))) return [];
  return [`Steps that reach the database need the backing services running first: ${code(up.command)}. The Docker build and the action steps (scanners) run only in CI.`];
}
