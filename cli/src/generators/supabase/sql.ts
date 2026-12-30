import { FieldSpec } from "../fields";
import { ResourceNames } from "../names";

/**
 * The SQL the Supabase generators write (patterns 1.3, 1.6 and 1.9): a
 * migration with its header, and a pgTAP suite inside begin; … rollback;.
 * Pure functions of their inputs, so a generator run is deterministic.
 */

export interface MigrationHeader {
  name: string;
  what: string[];
  why: string[];
  reversible: string[];
}

/** The header every migration carries (doctor --architecture checks it). */
export function renderHeader(header: MigrationHeader): string {
  const block = (label: string, lines: string[]) => lines.map((line, index) => `-- ${index === 0 ? `${label}: ` : "  "}${line}`);
  return [
    `-- Migration: ${header.name}`,
    "--",
    ...block("What", header.what),
    "--",
    ...block("Why", header.why),
    "--",
    ...block("Reversible", header.reversible),
    "--",
    "-- Forward-only: never edit this file once it may have been applied anywhere; fix it with a new migration.",
    "",
  ].join("\n");
}

/** A column of a generated table, resolved against the tables that exist. */
export interface SqlColumn {
  field: FieldSpec;
  /** For a ref: the table it references, qualified (public.orders or auth.users). */
  references?: string;
}

const SQL_TYPES: Readonly<Record<string, string>> = {
  string: "text",
  text: "text",
  int: "integer",
  float: "double precision",
  boolean: "boolean",
  datetime: "timestamptz",
  uuid: "uuid",
  ref: "uuid",
};

function columnLine(column: SqlColumn, table: string): string {
  const { field } = column;
  const parts = [field.column, SQL_TYPES[field.type]];
  if (!field.optional) parts.push("not null");
  if (column.references) {
    parts.push(`references ${column.references} (id) on delete ${column.references === "auth.users" ? "cascade" : "restrict"}`);
  }
  if (field.type === "string") parts.push(`constraint ${table}_${field.column}_length check (char_length(${field.column}) between 1 and 255)`);
  if (field.type === "text") parts.push(`constraint ${table}_${field.column}_length check (char_length(${field.column}) <= 10000)`);
  return parts.join(" ");
}

/** Values of the column's type for the tests (0: created, 1: the owner's change, 2: a stranger's attempt); refs use the fixture ids the suite prepares. */
function sampleValue(column: SqlColumn, which: 0 | 1 | 2 = 0): string {
  const { field } = column;
  if (column.references === "auth.users") return "'11111111-1111-4111-8111-111111111111'";
  if (column.references) return `current_setting('praxis.fixture_${field.column}')::uuid`;
  const values: Readonly<Record<string, readonly [string, string, string]>> = {
    string: ["'sample'", "'changed'", "'stranger'"],
    text: ["'sample text'", "'changed text'", "'stranger text'"],
    int: ["1", "2", "3"],
    float: ["1.5", "2.5", "3.5"],
    boolean: ["true", "false", "true"],
    datetime: ["'2026-01-01 00:00:00+00'", "'2026-02-01 00:00:00+00'", "'2026-03-01 00:00:00+00'"],
    uuid: ["'00000000-0000-4000-8000-000000000001'", "'00000000-0000-4000-8000-000000000002'", "'00000000-0000-4000-8000-000000000003'"],
  };
  return values[field.type]?.[which] ?? "null";
}

/** Who the signed-in user is in SQL: Supabase Auth's uuid, or Clerk's user id (the sub claim, text). */
export type AuthIdentity = "platform" | "clerk";

const CALLER: Readonly<Record<AuthIdentity, string>> = {
  platform: "(select auth.uid())",
  clerk: "(select auth.jwt() ->> 'sub')",
};

export interface ResourceSqlOptions {
  identity?: AuthIdentity;
  /** compliance-audit: audit the new table. */
  audit?: boolean;
  /** An adopted project without Praxis's foundation migration: the migration makes the schema `private` too. */
  createPrivate?: boolean;
  /** The trigger function, when the project has a private.set_updated_at of its own. */
  touch?: string;
}

export function renderResourceMigration(names: ResourceNames, columns: SqlColumn[], migration: string, options: ResourceSqlOptions = {}): string {
  const table = names.feature;
  const qualified = `public.${table}`;
  const identity = options.identity ?? "platform";
  const caller = CALLER[identity];
  const touch = options.touch ?? "private.set_updated_at";
  const owner = identity === "clerk"
    ? "  owner_id text not null default (auth.jwt() ->> 'sub') constraint " + `${table}_owner_id_length check (char_length(owner_id) between 1 and 255)`
    : "  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade";
  const lines = [
    renderHeader({
      name: migration,
      what: [
        `creates ${qualified}, the ${names.labelPlural} resource: an owner (${identity === "clerk" ? "the Clerk user id" : "auth.users"}), its fields and timestamps,`,
        "row level security with owner-only policies, grants for authenticated only, and the updated_at trigger.",
      ],
      why: [`written by praxiflow add resource ${table}; every row belongs to the signed-in user who created it.`],
      reversible: [
        `yes, while nothing references it: a new migration that runs \`drop table ${qualified};\``,
        `(${touch} stays: other tables use it).`,
      ],
    }),
    ...(options.createPrivate ? ["-- For what is not part of the Data API: nobody but its owner may use it.", "create schema if not exists private;", ""] : []),
    "-- Sets updated_at on every update. Shared by every generated table; replacing it is harmless.",
    `create or replace function ${touch}()`,
    "returns trigger",
    "language plpgsql",
    "set search_path = ''",
    "as $$",
    "begin",
    "  new.updated_at := now();",
    "  return new;",
    "end;",
    "$$;",
    "",
    `revoke all on function ${touch}() from public, anon, authenticated;`,
    "",
    `create table ${qualified} (`,
    [
      "  id uuid primary key default gen_random_uuid()",
      owner,
      ...columns.map((column) => `  ${columnLine(column, table)}`),
      "  created_at timestamptz not null default now()",
      "  updated_at timestamptz not null default now()",
    ].join(",\n"),
    ");",
    "",
    `comment on table ${qualified} is '${names.labelPlural}: one row per item, owned by the user who created it (owner_id). Generated by praxiflow add resource.';`,
    "",
    "-- The owner's newest rows first, and the policies' owner_id lookups.",
    `create index ${table}_owner_created_idx on ${qualified} (owner_id, created_at desc, id);`,
    ...columns.filter((column) => column.references).map((column) => `create index ${table}_${column.field.column}_idx on ${qualified} (${column.field.column});`),
    "",
    `create trigger ${table}_set_updated_at`,
    `  before update on ${qualified}`,
    `  for each row execute function ${touch}();`,
    "",
    "-- Row level security in the migration that creates the table, with explicit grants.",
    `alter table ${qualified} enable row level security;`,
    "",
    `revoke all on table ${qualified} from public, anon, authenticated;`,
    `grant select, insert, update, delete on table ${qualified} to authenticated;`,
    "",
    `-- ${caller} is evaluated once per query, not once per row.`,
    `create policy "${table}: owners read their rows"`,
    `  on ${qualified} for select to authenticated`,
    `  using (${caller} = owner_id);`,
    "",
    `create policy "${table}: owners create their rows"`,
    `  on ${qualified} for insert to authenticated`,
    `  with check (${caller} = owner_id);`,
    "",
    `create policy "${table}: owners update their rows"`,
    `  on ${qualified} for update to authenticated`,
    `  using (${caller} = owner_id)`,
    `  with check (${caller} = owner_id);`,
    "",
    `create policy "${table}: owners delete their rows"`,
    `  on ${qualified} for delete to authenticated`,
    `  using (${caller} = owner_id);`,
    "",
    ...(options.audit ? ["-- compliance-audit: every insert, update and delete writes an audit row.", `select private.enable_audit('${qualified}');`, ""] : []),
  ];
  return lines.join("\n");
}

const OWNER = "11111111-1111-4111-8111-111111111111";
const STRANGER = "22222222-2222-4222-8222-222222222222";
/** The same two users as Clerk ids (sub claims), for a Clerk project's suites. */
const CLERK_IDS: Readonly<Record<string, string>> = { [OWNER]: "user_praxis_owner", [STRANGER]: "user_praxis_stranger" };

/** The test users every generated suite creates (inside its transaction). */
function fixtureUsers(): string[] {
  return [
    "-- Two users: the owner and a stranger.",
    "insert into auth.users (id, email, aud, role) values",
    `  ('${OWNER}', 'owner@example.com', 'authenticated', 'authenticated'),`,
    `  ('${STRANGER}', 'stranger@example.com', 'authenticated', 'authenticated');`,
  ];
}

function asUser(id: string, identity: AuthIdentity = "platform"): string[] {
  return [
    "set local role authenticated;",
    `set local request.jwt.claims to '{"sub":"${identity === "clerk" ? CLERK_IDS[id] : id}","role":"authenticated"}';`,
  ];
}

/**
 * A row for a referenced table, with a value for every required column (a
 * referenced table's own references first): the parents a ref field needs.
 */
const FIXTURE_FUNCTION = [
  "-- A row in a referenced table, with a value for each required column (its own references first).",
  "create function pg_temp.praxis_fixture(p_table regclass, p_owner uuid)",
  "returns uuid",
  "language plpgsql",
  "as $fixture$",
  "declare",
  "  v_columns text[] := '{}';",
  "  v_values text[] := '{}';",
  "  v_id uuid;",
  "  r record;",
  "begin",
  "  for r in",
  "    select a.attname, format_type(a.atttypid, a.atttypmod) as type, a.atthasdef as has_default,",
  "      (select c.confrelid::regclass from pg_constraint c",
  "        where c.conrelid = p_table and c.contype = 'f' and c.conkey = array[a.attnum]) as target",
  "    from pg_attribute a",
  "    where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped and a.attnotnull",
  "      and a.attgenerated = '' and a.attidentity = ''",
  "    order by a.attnum",
  "  loop",
  "    if r.attname = 'owner_id' then",
  "      v_columns := v_columns || quote_ident(r.attname);",
  "      v_values := v_values || quote_literal(p_owner);",
  "    elsif not r.has_default then",
  "      v_columns := v_columns || quote_ident(r.attname);",
  "      v_values := v_values || case",
  "        when r.target = 'auth.users'::regclass then quote_literal(p_owner)",
  "        when r.target is not null then quote_literal(pg_temp.praxis_fixture(r.target, p_owner))",
  "        when r.type in ('text', 'character varying') then quote_literal('fixture')",
  "        when r.type in ('integer', 'bigint', 'smallint', 'numeric', 'double precision', 'real') then '1'",
  "        when r.type = 'boolean' then 'true'",
  "        when r.type like 'timestamp%' or r.type = 'date' then 'now()'",
  "        when r.type = 'uuid' then 'gen_random_uuid()'",
  "        when r.type in ('json', 'jsonb') then quote_literal('{}')",
  "        else 'default'",
  "      end;",
  "    end if;",
  "  end loop;",
  "  if array_length(v_columns, 1) is null then",
  "    execute format('insert into %s default values returning id', p_table) into v_id;",
  "  else",
  "    execute format('insert into %s (%s) values (%s) returning id', p_table,",
  "      array_to_string(v_columns, ', '), array_to_string(v_values, ', ')) into v_id;",
  "  end if;",
  "  return v_id;",
  "end;",
  "$fixture$;",
];

/** The pgTAP suite of a resource: RLS on, grants, and owner / stranger / anon behaviour. */
export function renderResourceTest(names: ResourceNames, columns: SqlColumn[], file: string, identity: AuthIdentity = "platform"): string {
  const table = names.feature;
  const ownerValue = identity === "clerk" ? CLERK_IDS[OWNER] : OWNER;
  const qualified = `public.${table}`;
  const parents = columns.filter((column) => column.references && column.references !== "auth.users");
  const insertColumns = columns.map((column) => column.field.column);
  const insertValues = columns.map((column) => sampleValue(column));
  const insert = insertColumns.length
    ? `insert into ${qualified} (${insertColumns.join(", ")}) values (${insertValues.join(", ")})`
    : `insert into ${qualified} default values`;
  const strangerInsert = `insert into ${qualified} (${["owner_id", ...insertColumns].join(", ")}) values (${[`'${ownerValue}'`, ...insertValues].join(", ")})`;
  // The column the update tests change: the first plain field, else created_at.
  const changeable = columns.find((column) => !column.references && column.field.type !== "uuid");
  const column = changeable?.field.column ?? "created_at";
  const value = (which: 1 | 2) => (changeable ? sampleValue(changeable, which) : which === 1 ? "'2000-01-01 00:00:00+00'" : "'1999-01-01 00:00:00+00'");
  const count = `(select count(*)::integer from ${qualified})`;
  const holds = (which: 1 | 2) => `(select ${column} = ${value(which)} from ${qualified})`;
  const tests: string[] = [
    `select has_table('public', '${table}', '${qualified} exists');`,
    `select ok((select relrowsecurity from pg_catalog.pg_class where oid = '${qualified}'::regclass), '${qualified} has row level security enabled');`,
    `select ok(not has_table_privilege('anon', '${qualified}', 'select, insert, update, delete'), 'anon holds no privilege on ${qualified}');`,
    `select ok(has_table_privilege('authenticated', '${qualified}', 'select, insert, update, delete'), 'authenticated may reach ${qualified} (row level security decides which rows)');`,
    `select is((select count(*)::integer from pg_catalog.pg_policy where polrelid = '${qualified}'::regclass), 4, '${qualified} has the four owner policies');`,
  ];
  const lines: string[] = [
    `-- ${file}: ${qualified} (praxiflow add resource ${table}).`,
    "-- The owner can create, read, update and delete their rows; a stranger and anon cannot.",
    "-- Runs inside one transaction and rolls back, so it leaves no rows behind.",
    "begin;",
    "create extension if not exists pgtap with schema extensions;",
    "",
    `select plan(${tests.length + 13});`,
    "",
    ...(identity === "clerk" ? ["-- Clerk users are not in auth.users: the suite signs in with their ids as the sub claim."] : fixtureUsers()),
    "",
  ];
  if (parents.length) {
    lines.push(...FIXTURE_FUNCTION, "", "-- The rows the ref fields point at, owned by the owner.", "do $$", "begin");
    for (const parent of parents) {
      lines.push(`  perform set_config('praxis.fixture_${parent.field.column}', pg_temp.praxis_fixture('${parent.references}', '${OWNER}')::text, true);`);
    }
    lines.push("end;", "$$;", "");
  }
  lines.push(
    ...tests,
    "",
    "-- The owner",
    ...asUser(OWNER, identity),
    `select lives_ok($$ ${insert} $$, 'the owner creates a row (owner_id defaults to the caller)');`,
    `select is(${count}, 1, 'the owner reads their row');`,
    `select lives_ok($$ update ${qualified} set ${column} = ${value(1)} $$, 'the owner updates their row');`,
    `select is(${holds(1)}, true, 'the owner''s change is stored');`,
    "",
    "-- A stranger: row level security hides the owner's rows, so updates and deletes change nothing.",
    ...asUser(STRANGER, identity),
    `select is(${count}, 0, 'a stranger reads none of the owner''s rows');`,
    `select lives_ok($$ update ${qualified} set ${column} = ${value(2)} $$, 'a stranger''s update runs');`,
    `select lives_ok($$ delete from ${qualified} $$, 'a stranger''s delete runs');`,
    `select throws_ok($$ ${strangerInsert} $$, '42501', null, 'a stranger cannot create a row owned by someone else');`,
    "",
    "-- Anonymous",
    "reset role;",
    "set local role anon;",
    `select throws_ok($$ select * from ${qualified} $$, '42501', null, 'anon cannot read ${qualified}');`,
    "",
    "-- The owner again",
    "reset role;",
    ...asUser(OWNER, identity),
    `select is(${holds(1)}, true, 'the stranger''s update changed nothing');`,
    `select is(${count}, 1, 'the stranger''s delete removed nothing');`,
    `select lives_ok($$ delete from ${qualified} $$, 'the owner deletes their row');`,
    `select is(${count}, 0, 'the owner''s delete removed it');`,
    "",
    "reset role;",
    "select * from finish();",
    "rollback;",
    "",
  );
  return lines.join("\n");
}

export type RpcRole = "authenticated" | "service_role";

export function renderRpcMigration(name: string, role: RpcRole, migration: string, identity: AuthIdentity = "platform"): string {
  const signature = `public.${name}()`;
  const body = role === "authenticated"
    ? [
      "declare",
      identity === "clerk" ? "  v_caller text := (select auth.jwt() ->> 'sub');" : "  v_caller uuid := (select auth.uid());",
      "begin",
      "  -- A capability, not a permission fix: check the caller first, then do one privileged step.",
      "  if v_caller is null then",
      "    raise exception 'sign in to call this function' using errcode = '42501';",
      "  end if;",
      "  -- Replace with the one privileged step this function exists for (a write RLS cannot express).",
      "  return jsonb_build_object('ok', true);",
      "end;",
    ]
    : [
      "begin",
      "  -- Internal: only Edge Functions (the service-role client) and pg_cron call this.",
      "  -- Replace with the one privileged step this function exists for.",
      "  return jsonb_build_object('ok', true);",
      "end;",
    ];
  return [
    renderHeader({
      name: migration,
      what: [`creates ${signature}, a security definer function that only ${role} may execute.`],
      why: [`written by praxiflow add rpc ${name} --role ${role}: a narrow capability with a fixed search_path and explicit grants.`],
      reversible: [`yes: a new migration that runs \`drop function ${signature};\``],
    }),
    `create function ${signature}`,
    "returns jsonb",
    "language plpgsql",
    "volatile",
    "security definer",
    "set search_path = ''",
    "as $$",
    ...body,
    "$$;",
    "",
    `comment on function ${signature} is '${role === "authenticated" ? "Callable by signed-in users only; checks the caller first." : "service_role only: Edge Functions and pg_cron."} Generated by praxiflow add rpc.';`,
    "",
    // Supabase's default privileges grant every new function to anon, authenticated and service_role.
    `revoke all on function ${signature} from public, anon, authenticated${role === "authenticated" ? ", service_role" : ""};`,
    `grant execute on function ${signature} to ${role};`,
    "",
  ].join("\n");
}

export function renderRpcTest(name: string, role: RpcRole, file: string, identity: AuthIdentity = "platform"): string {
  const signature = `public.${name}()`;
  const tests = [
    `select ok((select prosecdef from pg_catalog.pg_proc where oid = '${signature}'::regprocedure), '${name} is security definer');`,
    `select ok((select coalesce(proconfig, '{}') @> array['search_path=""'] from pg_catalog.pg_proc where oid = '${signature}'::regprocedure), '${name} fixes an empty search_path');`,
    `select ok(not has_function_privilege('anon', '${signature}', 'execute'), 'anon cannot execute ${name}');`,
    role === "authenticated"
      ? `select ok(has_function_privilege('authenticated', '${signature}', 'execute'), 'authenticated can execute ${name}');`
      : `select ok(not has_function_privilege('authenticated', '${signature}', 'execute'), 'authenticated cannot execute ${name}');`,
    role === "authenticated"
      ? `select ok(not has_function_privilege('service_role', '${signature}', 'execute'), 'service_role was not granted ${name} (only the role it is for)');`
      : `select ok(has_function_privilege('service_role', '${signature}', 'execute'), 'service_role can execute ${name}');`,
  ];
  const calls = role === "authenticated"
    ? [
      ...(identity === "clerk" ? [] : [...fixtureUsers(), ""]),
      "set local role authenticated;",
      `select throws_ok($$ select ${signature} $$, '42501', null, 'without a signed-in caller it refuses');`,
      `set local request.jwt.claims to '{"sub":"${identity === "clerk" ? CLERK_IDS[OWNER] : OWNER}","role":"authenticated"}';`,
      `select is(${signature} ->> 'ok', 'true', 'a signed-in caller gets the result');`,
      "reset role;",
    ]
    : [
      "set local role service_role;",
      `select is(${signature} ->> 'ok', 'true', 'service_role gets the result');`,
      "reset role;",
    ];
  return [
    `-- ${file}: ${signature} (praxiflow add rpc ${name} --role ${role}).`,
    "-- Privileges are asserted with has_function_privilege, not by calling and catching.",
    "begin;",
    "create extension if not exists pgtap with schema extensions;",
    "",
    `select plan(${tests.length + (role === "authenticated" ? 2 : 1)});`,
    "",
    ...tests,
    "",
    ...calls,
    "",
    "select * from finish();",
    "rollback;",
    "",
  ].join("\n");
}

export interface JobTarget {
  kind: "rpc" | "function";
  name: string;
}

export function renderJobMigration(name: string, schedule: string, target: JobTarget, migration: string): string {
  const job = name.replace(/_/g, "-");
  if (target.kind === "rpc") {
    const signature = `public.${target.name}()`;
    return [
      renderHeader({
        name: migration,
        what: [`schedules ${signature} with pg_cron as job "${job}" (${schedule}), and creates the function.`],
        why: [`written by praxiflow add job ${name} --schedule "${schedule}": scheduled work runs in the database, next to the data.`],
        reversible: [`yes: a new migration that runs \`select cron.unschedule('${job}');\` and \`drop function ${signature};\``],
      }),
      `create function ${signature}`,
      "returns jsonb",
      "language plpgsql",
      "volatile",
      "security definer",
      "set search_path = ''",
      "as $$",
      "begin",
      "  -- Replace with the work. Keep it idempotent: a run may repeat after a failure.",
      "  return jsonb_build_object('ok', true);",
      "end;",
      "$$;",
      "",
      `comment on function ${signature} is 'Run by pg_cron (job ${job}); service_role only. Generated by praxiflow add job.';`,
      "",
      `revoke all on function ${signature} from public, anon, authenticated;`,
      `grant execute on function ${signature} to service_role;`,
      "",
      `select cron.schedule('${job}', '${schedule}', $$select public.${target.name}()$$);`,
      "",
    ].join("\n");
  }
  return [
    renderHeader({
      name: migration,
      what: [`schedules the ${target.name} Edge Function with pg_cron as job "${job}" (${schedule}), called through pg_net.`],
      why: [`written by praxiflow add job ${name} --schedule "${schedule}" --function ${target.name}.`],
      reversible: [`yes: a new migration that runs \`select cron.unschedule('${job}');\``],
    }),
    "-- The call reads the project URL and the service-role key from Vault (docs/operations/manual-setup.md:",
    "-- the secrets project_url and service_role_key), so neither is written in a migration.",
    `select cron.schedule('${job}', '${schedule}', $$`,
    "  select net.http_post(",
    `    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/${target.name}',`,
    "    headers := jsonb_build_object(",
    "      'content-type', 'application/json',",
    "      'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')",
    "    ),",
    "    body := jsonb_build_object('dryRun', false),",
    "    timeout_milliseconds := 10000",
    "  );",
    "$$);",
    "",
  ].join("\n");
}

export function renderJobTest(name: string, schedule: string, target: JobTarget, file: string): string {
  const job = name.replace(/_/g, "-");
  const tests = [
    `select is((select schedule from cron.job where jobname = '${job}'), '${schedule}', 'pg_cron runs ${job} on its schedule');`,
  ];
  if (target.kind === "rpc") {
    const signature = `public.${target.name}()`;
    tests.push(
      `select ok(not has_function_privilege('anon', '${signature}', 'execute'), 'anon cannot execute ${target.name}');`,
      `select ok(not has_function_privilege('authenticated', '${signature}', 'execute'), 'authenticated cannot execute ${target.name}');`,
      `select ok(has_function_privilege('service_role', '${signature}', 'execute'), 'service_role can execute ${target.name}');`,
    );
  } else {
    tests.push(`select ok((select command from cron.job where jobname = '${job}') like '%/functions/v1/${target.name}%', 'the job calls the ${target.name} function');`);
  }
  return [
    `-- ${file}: the ${job} pg_cron job (praxiflow add job ${name}).`,
    "begin;",
    "create extension if not exists pgtap with schema extensions;",
    "",
    `select plan(${tests.length + (target.kind === "rpc" ? 1 : 0)});`,
    "",
    ...tests,
    ...(target.kind === "rpc"
      ? ["", "set local role service_role;", `select is(public.${target.name}() ->> 'ok', 'true', 'the job''s function runs');`, "reset role;"]
      : []),
    "",
    "select * from finish();",
    "rollback;",
    "",
  ].join("\n");
}

export function renderEmptyMigration(name: string): string {
  return [
    renderHeader({
      name,
      what: ["<what this migration changes>"],
      why: ["<why: the feature or fix it is for>"],
      reversible: ["<yes, and the migration that undoes it | no, and why>"],
    }),
    "-- Tables: enable row level security and grant explicitly in the migration that creates them.",
    "-- Policies: wrap auth.uid() as (select auth.uid()). security definer: fixed search_path, revoke/grant.",
    "",
  ].join("\n");
}
