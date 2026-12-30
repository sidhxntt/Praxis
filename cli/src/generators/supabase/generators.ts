import { readFile } from "node:fs/promises";
import path from "node:path";
import { adoptedSupabase } from "../../foundation/adopted";
import { supabaseMigrationTables } from "../../foundation/checks";
import { ChangeSet, insertAtAnchor } from "../changes";
import { parseFields } from "../fields";
import { checkFeatureName, checkMigrationName, resourceNames } from "../names";
import { generatorClock, nextMigrationTimestamp } from "../prisma";
import { recordFeature } from "../record";
import { alreadyExists, GeneratorOptions, GeneratorPostError } from "../shared";
import { checkSchedule } from "../job";
import { GeneratorError, GeneratorKind, GeneratorResult, GeneratorSummary } from "../types";
import {
  AUTH_MODES,
  AuthMode,
  functionNames,
  renderConfigBlock,
  renderDenoJson,
  renderEnvEntry,
  renderHandler,
  renderHandlerTest,
  renderIndex,
} from "./functionFiles";
import { asGeneratorProject, loadSupabaseProject, SupabaseProject } from "./project";
import {
  JobTarget,
  renderEmptyMigration,
  renderJobMigration,
  renderJobTest,
  renderResourceMigration,
  renderResourceTest,
  renderRpcMigration,
  renderRpcTest,
  RpcRole,
  SqlColumn,
} from "./sql";
import { defaultSupabaseTools, SupabaseTools, typesToolsMissing } from "./tools";

/**
 * The feature generators on Supabase (patterns 1.9):
 *
 *   add resource <name> [--fields ...]     migration (table, RLS, owner policies, grants,
 *                                          updated_at trigger), pgTAP suite, regenerated types
 *   add function <name> --auth <mode>      index.ts, handler.ts, handler_test.ts, deno.json,
 *                                          the config.toml block, the env names, the record
 *   add rpc <name> --role <role>           security definer migration, revoke/grant, pgTAP test
 *   add migration <name>                   an empty migration with the header
 *   add job <name> --schedule <cron>       a pg_cron schedule calling an RPC (or --function)
 *
 * Like the Express generators, each refuses before writing anything when it
 * would overwrite a file, and is deterministic (SOURCE_DATE_EPOCH pins the
 * migration timestamps).
 */

export interface SupabaseGeneratorOptions extends GeneratorOptions {
  /** supabase gen types on a throwaway database; tests replace it. */
  supabase?: SupabaseTools;
}

const ROLES: readonly RpcRole[] = ["authenticated", "service_role"];

/** <timestamp>_<name>.sql: today's date at 000000 (UTC), or one second after the newest migration. */
function migrationFile(project: SupabaseProject, name: string, now: Date, taken: string[] = []): string {
  const existing = [...project.migrationFiles, ...taken].map((file) => file.replace(/\.sql$/, ""));
  const used = existing.find((file) => file.replace(/^\d{14}_/, "") === name);
  if (used) throw alreadyExists(`${project.migrations}/${used}.sql`, "A migration name is used once; choose another name.");
  return `${nextMigrationTimestamp(existing, now)}_${name}.sql`;
}

/** The next free NN_ prefix for a pgTAP suite. */
function testFile(project: SupabaseProject, name: string, taken: string[] = []): string {
  const files = [...project.testFiles, ...taken];
  const clash = files.find((file) => file.replace(/^\d+_/, "") === `${name}_test.sql`);
  if (clash) throw alreadyExists(`${project.tests}/${clash}`, "Choose another name.");
  const numbers = files.map((file) => Number(/^(\d+)_/.exec(file)?.[1] ?? "0"));
  const next = Math.max(0, ...numbers) + 1;
  return `${String(next).padStart(2, "0")}_${name}_test.sql`;
}

async function migrationMap(project: SupabaseProject, changes: ChangeSet): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const file of project.migrationFiles) {
    const relative = `${project.migrations}/${file}`;
    files.set(relative, (await changes.read(relative)) ?? "");
  }
  return files;
}

function result(
  generator: GeneratorKind,
  project: SupabaseProject,
  changes: ChangeSet,
  options: SupabaseGeneratorOptions,
  details: { module: string | null; summary: Partial<GeneratorSummary>; notes: string[]; nextSteps: string[] },
): GeneratorResult {
  return {
    ok: true,
    generator,
    status: options.dryRun ? "dry-run" : "written",
    root: project.root,
    module: details.module,
    summary: { routes: [], model: null, migration: null, job: null, functions: [], ...details.summary },
    changes: changes.changes(),
    notes: details.notes,
    nextSteps: details.nextSteps,
  };
}

/** Writes the change set, then regenerates types/database.ts on a throwaway local database. */
async function finishWithTypes(
  generator: GeneratorKind,
  project: SupabaseProject,
  changes: ChangeSet,
  options: SupabaseGeneratorOptions,
  details: Parameters<typeof result>[4],
): Promise<GeneratorResult> {
  const typesFile = project.types;
  if (options.dryRun) {
    details.notes.push(`--dry-run starts no database, so ${typesFile} is not regenerated; a real run regenerates it with supabase gen types.`);
    return result(generator, project, changes, options, details);
  }
  const tools = options.supabase ?? defaultSupabaseTools;
  const missing = options.supabase ? undefined : typesToolsMissing(project.root);
  await changes.apply();
  const written = result(generator, project, changes, options, details);
  const failed = (cause: string) =>
    new GeneratorPostError(
      written,
      null,
      cause,
      `The ${generator} was written, but regenerating ${typesFile} failed: ${cause}\n` +
        `The changes were kept. To finish, start the local stack (${project.record.commands.dev ?? "supabase start"}) and run: ${project.record.commands.types ?? `supabase gen types --lang typescript --schema public > ${typesFile}`}`,
    );
  if (missing) throw failed(missing);
  let types: string;
  try {
    types = await tools.generateTypes(project.root, project.name ?? path.basename(project.root), adoptedSupabase(project.record) !== undefined);
  } catch (error) {
    throw failed(error instanceof Error ? error.message : String(error));
  }
  const absolute = path.join(project.root, ...typesFile.split("/"));
  const before = await readFile(absolute, "utf8").catch(() => undefined);
  if (before !== types) {
    const typesChange = new ChangeSet(project.root);
    await typesChange.update(typesFile, types);
    await typesChange.apply();
    written.changes = [...written.changes.filter((change) => change.path !== typesFile), { path: typesFile, action: before === undefined ? "create" as const : "update" as const }]
      .sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  }
  return written;
}

// ---------------------------------------------------------------------------
// add resource
// ---------------------------------------------------------------------------

/** How a generated migration starts private.set_updated_at: this one may be written again. */
const TOUCH = "every generated table; replacing it is harmless.\ncreate or replace function private.set_updated_at()";

export async function generateSupabaseResource(name: string, options: SupabaseGeneratorOptions & { fields?: string } = {}): Promise<GeneratorResult> {
  const project = await loadSupabaseProject(options.cwd ?? process.cwd(), "resource");
  const table = checkFeatureName(name);
  const names = resourceNames(table);
  const specs = parseFields(options.fields);
  const changes = new ChangeSet(project.root);
  const tables = supabaseMigrationTables(project.record, await migrationMap(project, changes));
  if (tables.includes(`public.${table}`)) {
    throw alreadyExists(`Table public.${table} (created in ${project.migrations})`, "A resource is generated once; change it with praxiflow add migration <name>.");
  }
  const columns: SqlColumn[] = specs.map((field) => {
    if (field.type !== "ref") return { field };
    const target = field.target!;
    if (target === table) {
      if (!field.optional) throw new GeneratorError("usage", `Field "${field.name}" references ${table} itself; make it optional (${field.name}:ref(${table})?), or the first row could never be created.`);
      return { field, references: `public.${table}` };
    }
    if (tables.includes(`public.${target}`)) return { field, references: `public.${target}` };
    if (target === "users" && project.authProvider === "clerk") {
      throw new GeneratorError("usage", `Field "${field.name}" references users, but with Clerk the users are not in auth.users. Store the Clerk user id as text (${field.name.replace(/Id$/, "")}ClerkId:string), or reference a table of your own.`);
    }
    if (target === "users") return { field, references: "auth.users" };
    throw new GeneratorError(
      "usage",
      `Field "${field.name}" references ${target}, but no migration in ${project.migrations} creates public.${target}${tables.filter((item) => item.startsWith("public.")).length ? ` (tables: ${tables.filter((item) => item.startsWith("public.")).map((item) => item.slice(7)).join(", ")})` : ""}. Generate it first (praxiflow add resource ${target}), or use ref(users) for auth.users.`,
    );
  });
  const now = options.now ?? generatorClock();
  const migrationName = `create_${table}`;
  const migration = migrationFile(project, migrationName, now);
  const test = testFile(project, table);
  const audit = project.record.capabilities.includes("compliance-audit");
  const sql = [...(await migrationMap(project, changes)).values()].join("\n");
  // Another function of that name would be replaced, and the tables that use it with it.
  const own = adoptedSupabase(project.record) !== undefined && /\bcreate\s+(?:or\s+replace\s+)?function\s+private\.set_updated_at\b/i.test(sql.split(TOUCH).join(""));
  await changes.create(`${project.migrations}/${migration}`, renderResourceMigration(names, columns, migration.replace(/\.sql$/, ""), { identity: project.authProvider, audit, createPrivate: adoptedSupabase(project.record) !== undefined && !/\bcreate\s+schema\s+(?:if\s+not\s+exists\s+)?"?private\b/i.test(sql), ...(own ? { touch: "private.praxis_set_updated_at" } : {}) }));
  await changes.create(`${project.tests}/${test}`, renderResourceTest(names, columns, test, project.authProvider));
  const commands = project.record.commands;
  return finishWithTypes("resource", project, changes, options, {
    module: table,
    summary: { model: `public.${table}`, migration: `${project.migrations}/${migration}` },
    notes: [],
    nextSteps: [
      `Apply it to the local database: supabase migration up (or ${commands.dev ?? "the dev script"} on a fresh stack).`,
      `Call it from the frontend with the user's session: supabase.from("${table}") (types in ${project.types}).`,
      `Check the project: ${commands.verify ?? "npx praxiflow verify"}`,
    ],
  });
}

// ---------------------------------------------------------------------------
// add function
// ---------------------------------------------------------------------------

export function checkAuthMode(value: string | undefined): AuthMode {
  if (value === undefined) {
    throw new GeneratorError("usage", `praxiflow add function needs --auth ${AUTH_MODES.join("|")}: who calls the function decides its verify_jwt and its verifier.`);
  }
  if (!(AUTH_MODES as readonly string[]).includes(value)) {
    throw new GeneratorError("usage", `--auth "${value}" is not one of ${AUTH_MODES.join(", ")}.`);
  }
  return value as AuthMode;
}

/** Whether the migrations create the table the rate limits are in. */
async function hasPolicyTable(project: SupabaseProject): Promise<boolean> {
  return [...(await migrationMap(project, new ChangeSet(project.root))).values()].some((sql) => /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?private\.operational_policy\b/i.test(sql));
}

/** The newest $policy$ block's JSON, from the migrations (the database's copy of operational_policy.json). */
function policyJson(text: string): string {
  return `${JSON.stringify(JSON.parse(text), null, 2)}\n`;
}

export async function generateSupabaseFunction(name: string, options: SupabaseGeneratorOptions & { auth?: string } = {}): Promise<GeneratorResult> {
  const project = await loadSupabaseProject(options.cwd ?? process.cwd(), "function");
  const fn = checkFeatureName(name, "function");
  const mode = checkAuthMode(options.auth);
  if (mode === "user" && project.authProvider === "clerk") {
    throw new GeneratorError(
      "not_available",
      "With Clerk on Supabase, signed-in users reach the database directly (row level security on auth.jwt() ->> 'sub'); an Edge Function would have to verify the Clerk session token against Clerk's keys, which this build does not write. Use praxiflow add rpc <name> --role authenticated, or --auth webhook, hook, public or operator. Nothing was written.",
    );
  }
  if (project.functionNames.includes(fn)) {
    throw alreadyExists(`${project.functions}/${fn}`, "A function is generated once; edit its handler.ts.");
  }
  if (mode === "public" && adoptedSupabase(project.record) && !(await hasPolicyTable(project))) {
    throw new GeneratorError(
      "not_available",
      "A public function is rate-limited in the database, with the tables and functions of Praxis's foundation migration. This project was adopted and does not have them. " +
        "praxiflow --config praxis.config.json --out <new folder> writes that migration (supabase/migrations/*_foundation.sql), with rate_limit.ts and idempotency.ts of supabase/functions/_shared: add them as a change of its own, the migration dated after your last one, and take the three out of \"exclude\" in praxis.config.json. It creates a schema named private and takes away every right on it, so read it first if the project uses that name. Nothing was written.",
    );
  }
  const names = functionNames(fn, mode);
  const changes = new ChangeSet(project.root);
  const folder = `${project.functions}/${fn}`;
  await changes.create(`${folder}/index.ts`, renderIndex(names, mode));
  await changes.create(`${folder}/handler.ts`, renderHandler(names, mode));
  await changes.create(`${folder}/handler_test.ts`, renderHandlerTest(names, mode));
  await changes.create(`${folder}/deno.json`, renderDenoJson());

  const config = await changes.require(project.config, "the function generator adds its [functions.<name>] block there");
  if (new RegExp(`^\\[functions\\.(?:"${fn}"|${fn})\\]`, "m").test(config)) {
    throw alreadyExists(`[functions.${fn}] in ${project.config}`, "Remove the block or choose another name.");
  }
  await changes.update(project.config, insertAtAnchor(config, "functions", renderConfigBlock(names, mode), project.config));

  const notes: string[] = [];
  if (names.secret) {
    const env = await changes.require(project.envExample, "the function generator lists its secret's name there");
    if (!new RegExp(`^${names.secret}=`, "m").test(env)) await changes.update(project.envExample, `${env.replace(/\n*$/, "\n")}${renderEnvEntry(names, mode)}`);
  }

  let migration: string | null = null;
  if (mode === "public") {
    // A public function is rate-limited with its own policy, which the database holds too.
    const policyFile = `${project.functions}/_shared/operational_policy.json`;
    const policy = JSON.parse(await changes.require(policyFile, "a public function gets its rate limit there")) as { rateLimits?: Record<string, unknown> };
    if (policy.rateLimits?.[fn]) throw alreadyExists(`The rate limit "${fn}" in ${policyFile}`, "Choose another name.");
    policy.rateLimits = { ...policy.rateLimits, [fn]: { windowSeconds: 60, limit: 60 } };
    const text = policyJson(JSON.stringify(policy));
    await changes.update(policyFile, text);
    const file = migrationFile(project, `rate_limit_${fn}`, options.now ?? generatorClock());
    migration = `${project.migrations}/${file}`;
    await changes.create(migration, [
      "-- Migration: " + file.replace(/\.sql$/, ""),
      "--",
      `-- What: adds the "${fn}" rate limit (60 requests a minute per hashed client IP) to the`,
      "--   database's copy of supabase/functions/_shared/operational_policy.json.",
      "--",
      `-- Why: written by praxiflow add function ${fn} --auth public; the database enforces the limits the file states.`,
      "--",
      "-- Reversible: yes: a new migration that sets the policy without the entry (and the file to match).",
      "--",
      "-- The JSON between the $policy$ markers must equal operational_policy.json (_shared/config_test.ts checks it).",
      "",
      `update private.operational_policy set policy = $policy$${text.trimEnd()}$policy$::jsonb, updated_at = now();`,
      "",
    ].join("\n"));
  }

  const generatorProject = asGeneratorProject(project);
  await recordFeature(changes, generatorProject, fn, notes);
  if (!options.dryRun) await changes.apply();
  const commands = project.record.commands;
  const serve = `supabase functions serve ${fn} --env-file supabase/.env.development.local`;
  return result("function", project, changes, options, {
    module: fn,
    summary: { routes: [`POST /functions/v1/${fn}`], migration },
    notes,
    nextSteps: [
      `Write the work in ${folder}/handler.ts (index.ts wires the ${mode} check: keep it).`,
      ...(names.secret ? [`Set ${names.secret} in supabase/.env.development.local and as a project secret (supabase secrets set).`] : []),
      `Serve it locally: ${serve}`,
      `Check the project: ${commands.verify ?? "npx praxiflow verify"}`,
    ],
  });
}

// ---------------------------------------------------------------------------
// add rpc
// ---------------------------------------------------------------------------

export async function generateSupabaseRpc(name: string, options: SupabaseGeneratorOptions & { role?: string } = {}): Promise<GeneratorResult> {
  const project = await loadSupabaseProject(options.cwd ?? process.cwd(), "rpc");
  const rpc = checkFeatureName(name, "function");
  if (options.role === undefined || !(ROLES as readonly string[]).includes(options.role)) {
    throw new GeneratorError("usage", `praxiflow add rpc needs --role ${ROLES.join("|")}: authenticated for signed-in users (it checks the caller first), service_role for Edge Functions and pg_cron only.${options.role ? ` "${options.role}" is not one of them.` : ""}`);
  }
  const role = options.role as RpcRole;
  const changes = new ChangeSet(project.root);
  const existing = [...(await migrationMap(project, changes)).values()].join("\n");
  if (new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+public\\.${rpc}\\s*\\(`, "i").test(existing)) {
    throw alreadyExists(`Function public.${rpc}() (in ${project.migrations})`, "Change it with praxiflow add migration <name>.");
  }
  const migration = migrationFile(project, `rpc_${rpc}`, options.now ?? generatorClock());
  const test = testFile(project, `rpc_${rpc}`);
  await changes.create(`${project.migrations}/${migration}`, renderRpcMigration(rpc, role, migration.replace(/\.sql$/, ""), project.authProvider));
  await changes.create(`${project.tests}/${test}`, renderRpcTest(rpc, role, test, project.authProvider));
  return finishWithTypes("rpc", project, changes, options, {
    module: null,
    summary: { model: `public.${rpc}()`, migration: `${project.migrations}/${migration}` },
    notes: [],
    nextSteps: [
      `Write its one privileged step in ${project.migrations}/${migration} before it is applied anywhere (after that, change it in a new migration).`,
      role === "authenticated"
        ? `Call it with the user's session: supabase.rpc("${rpc}").`
        : `Call it from an Edge Function with the service-role client: serviceClient(config).rpc("${rpc}").`,
      `Check the project: ${project.record.commands.verify ?? "npx praxiflow verify"}`,
    ],
  });
}

// ---------------------------------------------------------------------------
// add migration
// ---------------------------------------------------------------------------

export async function generateSupabaseMigration(name: string, options: SupabaseGeneratorOptions = {}): Promise<GeneratorResult> {
  const project = await loadSupabaseProject(options.cwd ?? process.cwd(), "migration");
  const migration = checkMigrationName(name);
  const changes = new ChangeSet(project.root);
  const file = migrationFile(project, migration, options.now ?? generatorClock());
  await changes.create(`${project.migrations}/${file}`, renderEmptyMigration(file.replace(/\.sql$/, "")));
  if (!options.dryRun) await changes.apply();
  return result("migration", project, changes, options, {
    module: null,
    summary: { migration: `${project.migrations}/${file}` },
    notes: [],
    nextSteps: [
      `Fill in the header (What, Why, Reversible) and write the SQL in ${project.migrations}/${file}.`,
      "Apply it locally: supabase migration up; then regenerate the types: " + (project.record.commands.types ?? "supabase gen types"),
      `Check the project: ${project.record.commands.verify ?? "npx praxiflow verify"}`,
    ],
  });
}

// ---------------------------------------------------------------------------
// add job
// ---------------------------------------------------------------------------

export async function generateSupabaseJob(name: string, options: SupabaseGeneratorOptions & { schedule?: string; function?: string } = {}): Promise<GeneratorResult> {
  const project = await loadSupabaseProject(options.cwd ?? process.cwd(), "job");
  const job = checkFeatureName(name, "job");
  if (options.schedule === undefined) {
    throw new GeneratorError("usage", 'praxiflow add job on Supabase needs --schedule "<cron>": pg_cron runs the job, as "0 3 * * *" for 03:00 every day.');
  }
  const schedule = checkSchedule(options.schedule);
  let target: JobTarget = { kind: "rpc", name: `job_${job}` };
  if (options.function !== undefined) {
    // One of an adopted project may have a hyphen in its name.
    const fn = project.functionNames.includes(options.function) ? options.function : checkFeatureName(options.function, "function");
    if (!project.functionNames.includes(fn)) {
      throw new GeneratorError("usage", `There is no function ${fn} in ${project.functions}${project.functionNames.length ? ` (functions: ${project.functionNames.join(", ")})` : ""}. Create it first: praxiflow add function ${fn} --auth operator`);
    }
    target = { kind: "function", name: fn };
  }
  const changes = new ChangeSet(project.root);
  const existing = [...(await migrationMap(project, changes)).values()].join("\n");
  const jobName = job.replace(/_/g, "-");
  if (existing.includes(`cron.schedule('${jobName}'`)) throw alreadyExists(`The pg_cron job ${jobName} (in ${project.migrations})`, "Choose another name.");
  const migration = migrationFile(project, `job_${job}`, options.now ?? generatorClock());
  const test = testFile(project, `job_${job}`);
  await changes.create(`${project.migrations}/${migration}`, renderJobMigration(job, schedule, target, migration.replace(/\.sql$/, "")));
  await changes.create(`${project.tests}/${test}`, renderJobTest(job, schedule, target, test));
  const details = {
    module: null,
    summary: { job: jobName, migration: `${project.migrations}/${migration}` },
    notes: target.kind === "function" ? ["The job reads project_url and service_role_key from Vault; docs/operations/manual-setup.md says how to set them."] : [],
    nextSteps: [
      target.kind === "rpc"
        ? `Write the work in public.${target.name}() in ${project.migrations}/${migration} before it is applied anywhere.`
        : `Keep ${target.name} idempotent: pg_cron may run it again after a failure.`,
      `Check the project: ${project.record.commands.verify ?? "npx praxiflow verify"}`,
    ],
  };
  if (target.kind === "function") {
    if (!options.dryRun) await changes.apply();
    return result("job", project, changes, options, details);
  }
  return finishWithTypes("job", project, changes, options, details);
}
