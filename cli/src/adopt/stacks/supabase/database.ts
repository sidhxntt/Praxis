import type { Finding } from "../../../verify/types";
import { Accepted, ADOPTION_FILE, finding } from "../../stack";

/*
 * The whole database, read from its catalogs right after the migrations were
 * applied: every table, column, constraint, index, policy, grant, function,
 * trigger and the rest, each as a line of text. Stage 1 records it, and every
 * later stage compares: the database after an adoption is exactly the one
 * before it. The bodies of functions, and what a trigger, a view or a job
 * says, are kept as a hash only, because such text may hold a key.
 */

/** "policy public.orders "owners read"": what it says. By kind, then by name. */
export type DatabaseRecord = Record<string, Record<string, string>>;

/** Schemas of the platform. What is in them is its own; policies, triggers and grants there may be the project's. */
const PLATFORM = "'auth', 'storage', 'realtime', 'extensions', 'graphql', 'graphql_public', 'vault', 'pgbouncer', 'supabase_functions', 'net', 'cron', 'pgsodium', 'pgsodium_masks', 'pgmq'";

/** One JSON array [kind, name, text] on each line. The parts only some projects have are asked for when they are there. */
export const CATALOG_SQL = String.raw`\set ON_ERROR_STOP 1
\pset format unaligned
\pset tuples_only on
set search_path = pg_catalog;
with ns as (
  select oid, nspname::text as nspname, nspowner, nspacl, nspname in (${PLATFORM}) as platform from pg_namespace
  where nspname !~ '^pg_(toast|temp)' and nspname not in ('pg_catalog', 'information_schema', '_realtime', '_analytics', 'supabase_migrations')
), ext as (
  select classid, objid from pg_depend where deptype = 'e'
), rel as (
  select c.*, n.nspname, n.platform, format('%I.%I', n.nspname, c.relname) as full_name from pg_class c join ns n on n.oid = c.relnamespace
  -- Realtime makes a partition for every day.
  where not (n.platform and c.relispartition) and not exists (select 1 from ext where classid = 'pg_class'::regclass and objid = c.oid)
), fn as (
  select p.*, n.platform, format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) as full_name from pg_proc p join ns n on n.oid = p.pronamespace
  where p.prokind <> 'a' and not exists (select 1 from ext where classid = 'pg_proc'::regclass and objid = p.oid)
), who as (
  select oid, rolname::text as rolname from pg_roles union all select 0, 'public'
), facts(kind, name, fact) as (
  select 'schema', nspname, 'owner ' || pg_get_userbyid(nspowner) from ns
  union all select 'extension', extname::text, format('%s in %s', extversion, n.nspname) from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  union all select case relkind when 'v' then 'view' when 'm' then 'materialized view' when 'S' then 'sequence' when 'f' then 'foreign table' else 'table' end, full_name,
    concat_ws(', ', 'owner ' || pg_get_userbyid(relowner),
      case when relkind in ('r', 'p') then 'row level security ' || case when relrowsecurity then 'on' else 'off' end || case when relforcerowsecurity then ' and forced' else '' end end,
      case when relpersistence <> 'p' then 'persistence ' || relpersistence::text end,
      case when relreplident <> 'd' and relkind in ('r', 'p') then 'replica identity ' || relreplident::text end,
      case when relkind = 'p' then 'partitioned ' || pg_get_partkeydef(oid) end,
      case when relispartition then 'partition ' || pg_get_expr(relpartbound, oid) end,
      (select 'inherits ' || string_agg(inhparent::regclass::text, ' ' order by inhseqno) from pg_inherits where inhrelid = rel.oid),
      'options ' || nullif(array_to_string(reloptions, ' '), ''),
      case when relkind in ('v', 'm') then 'query ' || md5(pg_get_viewdef(oid)) end,
      case when relkind = 'S' then (select format('%s from %s to %s start %s by %s%s', format_type(seqtypid, null), seqmin, seqmax, seqstart, seqincrement, case when seqcycle then ' cycle' else '' end) from pg_sequence where seqrelid = rel.oid) end)
    from rel where relkind in ('r', 'p', 'v', 'm', 'S', 'f') and not platform
  union all select 'column', format('%s.%I', r.full_name, a.attname),
    concat_ws(', ', format_type(a.atttypid, a.atttypmod), case when a.attnotnull then 'not null' end,
      case when a.attidentity <> '' then 'identity ' || a.attidentity::text end,
      case when a.attgenerated <> '' then 'generated ' || pg_get_expr(d.adbin, d.adrelid) when d.adbin is not null then 'default ' || pg_get_expr(d.adbin, d.adrelid) end,
      case when a.attcollation <> t.typcollation then 'collation ' || a.attcollation::regcollation::text end)
    from pg_attribute a join rel r on r.oid = a.attrelid join pg_type t on t.oid = a.atttypid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attnum > 0 and not a.attisdropped and r.relkind in ('r', 'p', 'v', 'm', 'f') and not r.platform
  union all select 'constraint', format('%s %I', coalesce(r.full_name, 'domain ' || nullif(c.contypid, 0)::regtype::text), c.conname), pg_get_constraintdef(c.oid)
    from pg_constraint c join ns n on n.oid = c.connamespace left join rel r on r.oid = c.conrelid where not n.platform and (r.oid is not null or c.contypid <> 0)
  union all select 'index', i.indexrelid::regclass::text, pg_get_indexdef(i.indexrelid) || case when i.indisvalid then '' else ' (not valid)' end from pg_index i join rel r on r.oid = i.indrelid where not r.platform
  union all select 'policy', format('%s %s', r.full_name, to_json(p.polname::text)),
    concat_ws(' ', case when p.polpermissive then 'permissive' else 'restrictive' end, 'for', case p.polcmd when 'r' then 'select' when 'a' then 'insert' when 'w' then 'update' when 'd' then 'delete' else 'all' end,
      'to', (select string_agg(w.rolname, ', ' order by w.rolname) from who w where w.oid = any (p.polroles)), 'using (' || pg_get_expr(p.polqual, p.polrelid) || ')', 'with check (' || pg_get_expr(p.polwithcheck, p.polrelid) || ')')
    from pg_policy p join rel r on r.oid = p.polrelid
  union all select 'function', full_name,
    concat_ws(', ', 'returns ' || coalesce(pg_get_function_result(f.oid), 'nothing'), (select lanname::text from pg_language l where l.oid = f.prolang), 'owner ' || pg_get_userbyid(proowner),
      'arguments (' || nullif(pg_get_function_arguments(f.oid), pg_get_function_identity_arguments(f.oid)) || ')',
      case f.provolatile when 'i' then 'immutable' when 's' then 'stable' else 'volatile' end, case when prosecdef then 'security definer' else 'security invoker' end,
      case when proisstrict then 'strict' end, case when proleakproof then 'leakproof' end, case when prokind <> 'f' then 'kind ' || prokind::text end, 'parallel ' || proparallel::text, 'set ' || array_to_string(proconfig, '; '))
    from fn f where not platform
  union all select 'function body', full_name, md5(concat(prosrc, probin, pg_get_function_sqlbody(oid))) from fn where not platform
  union all select 'aggregate', format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)), a.aggtransfn::regproc::text || ' ' || a.aggfinalfn::regproc::text from pg_aggregate a join pg_proc p on p.oid = a.aggfnoid join ns n on n.oid = p.pronamespace
    where not n.platform and not exists (select 1 from ext where classid = 'pg_proc'::regclass and objid = p.oid)
  union all select 'trigger', format('%s %I', r.full_name, t.tgname), concat_ws(', ', 'calls ' || t.tgfoid::regproc::text, case t.tgenabled when 'O' then null when 'D' then 'disabled' else 'enabled ' || t.tgenabled::text end, 'definition ' || md5(pg_get_triggerdef(t.oid)))
    from pg_trigger t join rel r on r.oid = t.tgrelid where not t.tgisinternal
  union all select 'event trigger', evtname::text, concat_ws(', ', evtevent::text, evtfoid::regproc::text, evtenabled::text, array_to_string(evttags, ' ')) from pg_event_trigger
  union all select 'rule', format('%s %I', r.full_name, w.rulename), md5(pg_get_ruledef(w.oid)) from pg_rewrite w join rel r on r.oid = w.ev_class where w.rulename <> '_RETURN'
  union all select 'statistics', stxname::text, md5(pg_get_statisticsobjdef(s.oid)) from pg_statistic_ext s join ns n on n.oid = s.stxnamespace where not n.platform
  union all select 'type', format('%I.%I', n.nspname, t.typname), concat_ws(', ', 'owner ' || pg_get_userbyid(typowner), case typtype when 'e' then 'enum ' || (select string_agg(quote_literal(enumlabel), ', ' order by enumsortorder) from pg_enum where enumtypid = t.oid)
      when 'd' then 'domain ' || format_type(typbasetype, typtypmod) || case when typnotnull then ' not null' else '' end || coalesce(' default ' || typdefault, '')
      when 'c' then 'composite ' || (select string_agg(format('%I %s', attname, format_type(atttypid, atttypmod)), ', ' order by attnum) from pg_attribute where attrelid = t.typrelid and attnum > 0 and not attisdropped) else 'kind ' || typtype::text end)
    from pg_type t join ns n on n.oid = t.typnamespace left join pg_class c on c.oid = t.typrelid
    where not n.platform and (typtype in ('e', 'd', 'r') or (typtype = 'c' and c.relkind = 'c')) and not exists (select 1 from ext where classid = 'pg_type'::regclass and objid = t.oid)
  union all select 'publication', pubname::text, concat_ws(', ', case when puballtables then 'all tables' end, case when pubinsert then 'insert' end, case when pubupdate then 'update' end, case when pubdelete then 'delete' end, case when pubtruncate then 'truncate' end, case when pubviaroot then 'via root' end) from pg_publication
  union all select 'published table', format('%I %I.%I', pubname, schemaname, tablename), concat_ws(' ', array_to_string(attnames, ', '), 'where ' || rowfilter) from pg_publication_tables where schemaname <> 'realtime'
  union all select 'grant', o.object || ' to ' || coalesce(w.rolname, x.grantee::text), string_agg(lower(x.privilege_type) || case when x.is_grantable then ' (may grant)' else '' end, ', ' order by x.privilege_type)
    from (
      select 'schema ' || nspname, coalesce(nspacl, acldefault('n', nspowner)) from ns
      union all select case when relkind = 'S' then 'sequence ' else 'table ' end || full_name, coalesce(relacl, acldefault(case when relkind = 'S' then 's' else 'r' end::"char", relowner)) from rel where relkind in ('r', 'p', 'v', 'm', 'S', 'f') and nspname <> 'realtime'
      union all select 'column ' || format('%s.%I', r.full_name, attname), attacl from pg_attribute a join rel r on r.oid = a.attrelid where attacl is not null and r.nspname <> 'realtime'
      union all select 'function ' || full_name, coalesce(proacl, acldefault('f', proowner)) from fn where not platform or proowner = (select oid from pg_roles where rolname = 'postgres')
      union all select 'type ' || format('%I.%I', n.nspname, typname), typacl from pg_type t join ns n on n.oid = typnamespace where typacl is not null and not n.platform
    ) o(object, acl), aclexplode(o.acl) x left join who w on w.oid = x.grantee group by 1, 2, w.rolname, x.grantee
  union all select 'default privilege', concat_ws(' ', 'of', pg_get_userbyid(defaclrole), 'in ' || n.nspname, 'on', case defaclobjtype when 'r' then 'tables' when 'S' then 'sequences' when 'f' then 'functions' when 'T' then 'types' else 'schemas' end), array_to_string(array(select unnest(defaclacl)::text order by 1), ' ') from pg_default_acl left join pg_namespace n on n.oid = defaclnamespace
  union all select 'role', rolname::text, concat_ws(', ', case when rolsuper then 'superuser' end, case when rolinherit then 'inherit' end, case when rolcreaterole then 'create role' end, case when rolcreatedb then 'create database' end, case when rolcanlogin then 'login' end, case when rolreplication then 'replication' end, case when rolbypassrls then 'bypasses row level security' end,
      'member of ' || (select string_agg(pg_get_userbyid(m.roleid), ' ' order by pg_get_userbyid(m.roleid)) from pg_auth_members m where m.member = r.oid)) from pg_roles r where rolname !~ '^pg_'
  union all select 'setting', concat_ws(' ', case when setrole <> 0 then 'role ' || pg_get_userbyid(setrole) end, case when setdatabase <> 0 then 'database' end, split_part(s, '=', 1)), md5(s) from pg_db_role_setting, unnest(setconfig) s where split_part(s, '=', 1) !~ '^app\.settings\.'
  union all select 'comment', pg_describe_object(d.classoid, d.objoid, d.objsubid), md5(d.description) from pg_description d where d.objoid >= 16384 and d.classoid in ('pg_class'::regclass, 'pg_proc'::regclass, 'pg_type'::regclass, 'pg_constraint'::regclass, 'pg_policy'::regclass, 'pg_trigger'::regclass)
    and not exists (select 1 from ext where ext.classid = d.classoid and ext.objid = d.objoid)
    and coalesce((select n.platform from pg_class c join ns n on n.oid = c.relnamespace where c.oid = d.objoid and d.classoid = 'pg_class'::regclass), (select n.platform from fn n where n.oid = d.objoid and d.classoid = 'pg_proc'::regclass), false) = false
    and pg_describe_object(d.classoid, d.objoid, d.objsubid) !~ '\m(auth|storage|realtime|net|cron|vault|graphql|extensions|pgsodium|pgmq)\.'
  union all select 'foreign server', srvname::text, md5(concat_ws(' ', srvtype, srvversion, array_to_string(srvoptions, ' '))) from pg_foreign_server
)
select json_build_array(kind, name, coalesce(fact, '')) from facts order by kind, name;
select to_regclass('storage.buckets') is not null as buckets, to_regclass('cron.job') is not null as jobs, to_regclass('vault.secrets') is not null as secrets \gset
\if :buckets
select json_build_array('bucket', id, (to_jsonb(b) - array['id', 'created_at', 'updated_at', 'owner', 'owner_id'])::text) from storage.buckets b order by id;
\endif
\if :jobs
select json_build_array('scheduled job', coalesce(jobname, 'job ' || jobid), concat_ws(', ', schedule, 'as ' || username, case when active then null else 'off' end, 'command ' || md5(command))) from cron.job order by jobname, jobid;
\endif
\if :secrets
select json_build_array('vault secret', name, 'there') from vault.secrets where name is not null order by name;
\endif
`;

/** What psql printed for CATALOG_SQL. */
export function parseCatalog(output: string): DatabaseRecord {
  const record: DatabaseRecord = {};
  for (const line of output.split("\n")) {
    if (!line.startsWith("[")) continue;
    const [kind, name, fact] = JSON.parse(line) as [string, string, string];
    // Two that have one name, such as an index with the name of a table in another schema, are both kept.
    const known = (record[kind] ??= {});
    known[name] = name in known ? `${known[name]}\n${fact}` : fact;
  }
  return record;
}

/** What is not the same when the same migrations are applied twice, such as a name made by chance, is not compared. */
export const CHANCE = "*";
/** import_101500 and import_101730: one object, whose name has the time in it. */
const withoutNumbers = (name: string) => name.replace(/\d+/g, "#");
export function agreed(first: DatabaseRecord, second: DatabaseRecord): DatabaseRecord {
  const record: DatabaseRecord = {};
  for (const [kind, names] of Object.entries(first)) {
    const others = second[kind] ?? {};
    const alike = new Set(Object.keys(others).filter((name) => !(name in names)).map(withoutNumbers));
    const kept = Object.entries(names).flatMap(([name, fact]) => {
      if (name in others) return [[name, fact === others[name] ? fact : CHANCE]];
      return alike.has(withoutNumbers(name)) ? [[withoutNumbers(name), CHANCE]] : [];
    });
    if (kept.length) record[kind] = Object.fromEntries(kept);
  }
  return record;
}

/* ------------------------------------------------------------- comparing */

export interface DatabaseChange {
  /** What to name to accept it: "policy public.orders \"owners read\"". */
  what: string;
  text: string;
}

/** The table a column, a constraint, an index, a policy, a trigger or a grant belongs to: it is gone or new with it. */
function holderOf(kind: string, name: string, fact: string, holders: readonly string[]): string | undefined {
  // notes_archive_id_seq belongs to notes_archive, not to notes.
  const longest = (fits: (table: string) => boolean) => holders.filter(fits).sort((left, right) => right.length - left.length)[0];
  const bare = (text: string) => text.replace(/"/g, "");
  const derived = (text: string) => longest((table) => bare(text).startsWith(`${bare(table)}_`));
  switch (kind) {
    case "column":
      return longest((table) => name.startsWith(`${table}.`));
    case "constraint": case "policy": case "trigger": case "rule":
      return longest((table) => name.startsWith(`${table} `));
    case "index":
      return longest((table) => fact.includes(` ON ${table} USING `) || fact.includes(` ON ONLY ${table} USING `)) ?? (/ ON /.test(fact) ? undefined : derived(name));
    case "published table":
      return longest((table) => name.endsWith(` ${table}`));
    case "sequence":
      return derived(name);
    case "grant": {
      const [, what, object] = /^(table|column|sequence) ([^]*) to /.exec(name) ?? [];
      if (what === "table") return holders.find((table) => table === object);
      if (what === "column") return longest((table) => object.startsWith(`${table}.`));
      return what === "sequence" ? derived(object) : undefined;
    }
    case "comment": {
      const [, what, object] = /(?:^| )(table|view|index|sequence) (\S+)$/.exec(name) ?? [];
      if (what === undefined) return undefined;
      return what === "table" || what === "view" ? holders.find((table) => table === object) : derived(object);
    }
    default:
      return undefined;
  }
}

const short = (text: string) => (text.length > 400 ? `${text.slice(0, 400)}…` : text);

export function compareDatabase(before: DatabaseRecord, now: DatabaseRecord): DatabaseChange[] {
  const changes: DatabaseChange[] = [];
  const tablesOf = (record: DatabaseRecord) => new Set(["table", "view", "materialized view", "foreign table"].flatMap((kind) => Object.keys(record[kind] ?? {})));
  const [had, has] = [tablesOf(before), tablesOf(now)];
  const tables = [...new Set([...had, ...has])];
  /** A part of a table that is new or gone as a whole is not named beside it. */
  const within = (kind: string, name: string, fact: string) => {
    const table = holderOf(kind, name, fact, tables);
    return table !== undefined && had.has(table) !== has.has(table);
  };
  for (const kind of [...new Set([...Object.keys(before), ...Object.keys(now)])].sort()) {
    const [old, current] = [before[kind] ?? {}, now[kind] ?? {}];
    for (const name of [...new Set([...Object.keys(old), ...Object.keys(current)])].sort()) {
      if (old[name] === current[name] || old[name] === CHANCE || (old[name] === undefined && old[withoutNumbers(name)] === CHANCE)) continue;
      const what = `${kind} ${name}`;
      if (current[name] === undefined || old[name] === undefined) {
        if (within(kind, name, current[name] ?? old[name])) continue;
        const [fact, state] = current[name] === undefined ? [old[name], "is gone"] : [current[name], "is new"];
        changes.push({ what, text: `the ${what} ${state}${/^[0-9a-f]{32}$/.test(fact) || !fact ? "" : `: ${short(fact)}`}` });
      } else if (/^[0-9a-f]{32}$/.test(old[name])) changes.push({ what, text: `the ${what} is not what it was` });
      else changes.push({ what, text: `the ${what} was: ${short(old[name])}\n  and is: ${short(current[name])}` });
    }
  }
  return changes;
}

/** "accepted" entries for the database, its migrations and config.toml have this for a route. */
export const DATABASE = "database";
export const forDatabase = (item: Accepted): boolean => [item.route].flat().every((route) => route === DATABASE);
const acceptedNames = (accepted: readonly Accepted[]) => accepted.filter(forDatabase).flatMap((item) => item.what);
export const migrationName = (file: string): string => `migration ${file}`;
/** What to add to "accepted", ready to copy. */
export const acceptance = (what: readonly string[]): string => JSON.stringify({ route: DATABASE, what, reason: "…" });
export const accepts = (accepted: readonly Accepted[], what: string): boolean => acceptedNames(accepted).includes(what);

/** One finding for everything that differs, and one for what was accepted and does not. `elsewhere` is what differs in the repository. */
export function databaseFindings(before: DatabaseRecord, now: DatabaseRecord, accepted: readonly Accepted[], elsewhere: readonly string[]): Finding[] {
  const changes = compareDatabase(before, now);
  const open = changes.filter((change) => !accepts(accepted, change.what));
  const findings: Finding[] = [];
  if (open.length) {
    findings.push(finding(
      "database-changed",
      `The database is not what it was: ${open.length} difference${open.length === 1 ? "" : "s"}.\n${open.slice(0, 40).map((change) => `- ${change.text}`).join("\n")}${open.length > 40 ? `\nand ${open.length - 40} more` : ""}`,
      `An adoption changes nothing in the database: take back the migration, the setting or the file that did this. If people work on the project meanwhile and the change is theirs, ask the person, then add this to "accepted" in ${ADOPTION_FILE} with the reason; it becomes part of the decision record: ${acceptance(open.slice(0, 40).map((change) => change.what))}`,
    ));
  }
  const known = new Set([...changes.map((change) => change.what), ...elsewhere]);
  const idle = acceptedNames(accepted).filter((what) => !known.has(what));
  if (idle.length) findings.push(finding("accepted-unused", `"accepted" has ${idle.join(", ")} for the database, and no such change was seen.`, "Take it out, or correct the name to that of the finding.", ADOPTION_FILE));
  return findings;
}

/* --------------------------------------------- what looks unsafe, to report */

const list = (items: readonly string[]) => (items.length > 30 ? `${items.slice(0, 30).join(", ")} and ${items.length - 30} more` : items.join(", "));

/**
 * Access rules a person should look at. They are what they are: adopt reports
 * them, and no step ever asks to change one.
 */
export function looksUnsafe(database: DatabaseRecord, exposed: readonly string[]): string[] {
  const visible = (name: string) => exposed.some((schema) => name.startsWith(`${schema}.`));
  const grants = database.grant ?? {};
  const roles = ["anon", "authenticated", "public"];
  const found: string[] = [];
  const say = (items: readonly string[], text: (names: string) => string) => { if (items.length) found.push(text(list(items))); };
  say(Object.entries(database.table ?? {}).filter(([name, fact]) => visible(name) && /row level security off/.test(fact) && roles.some((role) => grants[`table ${name} to ${role}`])).map(([name]) => name),
    (names) => `Tables without row level security that clients have rights on: ${names}`);
  say(Object.entries(database.policy ?? {}).filter(([, fact]) => /^permissive for (?:insert|update|delete|all) to .*\b(?:anon|authenticated|public)\b/.test(fact) && /(?:using|with check) \(true\)/.test(fact)).map(([name]) => name),
    (names) => `Policies that let every client write (\`true\`): ${names}`);
  const functions = Object.entries(database.function ?? {}).filter(([name, fact]) => visible(name) && /\bsecurity definer\b/.test(fact) && !/^returns (?:event_)?trigger\b/.test(fact));
  say(functions.filter(([name]) => ["anon", "public"].some((role) => grants[`function ${name} to ${role}`])).map(([name]) => name),
    (names) => `Functions that run with their owner's rights and that anyone may call without signing in: ${names}`);
  say(functions.filter(([, fact]) => !/\bset .*search_path=/.test(fact)).map(([name]) => name),
    (names) => `Functions that run with their owner's rights and set no search_path: ${names}`);
  return found;
}
