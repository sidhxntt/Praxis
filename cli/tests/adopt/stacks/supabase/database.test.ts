import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withWorkspace } from "../../../../src/adopt/sandbox";
import { agreed, CATALOG_SQL, compareDatabase, databaseFindings, DatabaseRecord, looksUnsafe, parseCatalog } from "../../../../src/adopt/stacks/supabase/database";
import { findCli, withStack } from "../../../../src/adopt/stacks/supabase/local";
import { cleanupScratch, repository } from "../../helpers";
import { PLANTS } from "./handAdopted";

/*
 * The comparison of the whole database, which is what an adoption of a
 * Supabase project rests on. The first part needs nothing. The second plants a
 * change of every kind in a real Supabase and looks whether it is seen; it
 * needs Docker and the CLI, so it runs only with PRAXIS_ADOPT_E2E=1.
 */

const BEFORE: DatabaseRecord = {
  table: { "public.orders": "owner postgres, row level security on", "public.order_lines": "owner postgres, row level security on" },
  column: { "public.orders.id": "uuid, not null", "public.orders.total": "integer" },
  policy: { 'public.orders "owners read"': "permissive for select to authenticated using ((auth.uid() = owner_id))" },
  "function body": { "public.close(id uuid)": "0".repeat(32) },
  index: { "public.orders_total_idx": "CREATE INDEX ..." },
  grant: { "table public.orders to anon": "select" },
  setting: { "role anon statement_timeout": "*" },
};
const after = (change: (record: DatabaseRecord) => void): DatabaseRecord => {
  const copy = structuredClone(BEFORE);
  change(copy);
  return copy;
};

describe("comparing two readings", () => {
  it("finds nothing when they are the same, and says what differs otherwise", () => {
    expect(compareDatabase(BEFORE, structuredClone(BEFORE))).toEqual([]);
    expect(databaseFindings(BEFORE, structuredClone(BEFORE), [], [])).toEqual([]);
    const now = after((record) => {
      record.policy['public.orders "owners read"'] = "permissive for select to public using (true)";
      record["function body"]["public.close(id uuid)"] = "1".repeat(32);
      delete record.index["public.orders_total_idx"];
      record.setting["role anon statement_timeout"] = "something else";
    });
    const [finding, ...more] = databaseFindings(BEFORE, now, [], []);
    expect(more).toEqual([]);
    expect(finding).toMatchObject({ rule: "adopt/database-changed", message: expect.stringMatching(/^The database is not what it was: 3 differences\./) });
    expect(finding.message).toContain('- the policy public.orders "owners read" was: permissive for select to authenticated using ((auth.uid() = owner_id))\n  and is: permissive for select to public using (true)');
    // A body is never repeated: it may hold a key.
    expect(finding.message).toContain("- the function body public.close(id uuid) is not what it was");
    expect(finding.message).toContain("- the index public.orders_total_idx is gone: CREATE INDEX");
    // What differed between the two readings of stage 1 is not compared.
    expect(finding.message).not.toContain("statement_timeout");
    expect(finding.fix).toContain("An adoption changes nothing in the database");
  });

  it("names a table that is new or gone once, and lets the person accept it by that name", () => {
    const now = after((record) => {
      record.table["public.notes"] = "owner postgres, row level security off";
      record.column["public.notes.id"] = "uuid";
      record.grant["table public.notes to anon"] = "select";
      record.index["public.notes_pkey"] = "CREATE UNIQUE INDEX";
      record.column["public.orders.note"] = "text";
    });
    expect(compareDatabase(BEFORE, now).map((change) => change.what)).toEqual(["column public.orders.note", "table public.notes"]);
    const accepted = [{ route: "database", what: ["table public.notes", "migration 20300101000000_notes.sql"], reason: "somebody else's" }];
    expect(databaseFindings(BEFORE, now, accepted, ["migration 20300101000000_notes.sql"])).toMatchObject([{ message: expect.stringContaining("1 difference.\n- the column public.orders.note is new: text") }]);
    expect(databaseFindings(BEFORE, structuredClone(BEFORE), accepted, ["migration 20300101000000_notes.sql"])).toMatchObject([{ rule: "adopt/accepted-unused", message: expect.stringContaining("table public.notes") }]);
  });

  it("does not take what belongs to another table or function for a part of a new one", () => {
    const old = after((record) => {
      record.table["public.notes_archive"] = "owner postgres, row level security on";
      record.column["public.notes_archive.id"] = "uuid";
      record.policy['public.notes_archive "mine"'] = "permissive for select to authenticated using ((auth.uid() = owner_id))";
      record.index["public.notes_archive_owner_idx"] = "CREATE INDEX notes_archive_owner_idx ON public.notes_archive USING btree (owner_id)";
      record.grant["function public.notes_count() to authenticated"] = "execute";
      record.grant["table public.notes_archive to anon"] = "select";
    });
    const now = structuredClone(old);
    now.table["public.notes"] = "owner postgres, row level security on";
    now.sequence = { "public.notes_id_seq": "bigint from 1" };
    now.grant["sequence public.notes_id_seq to anon"] = "usage";
    now.index["public.by_day"] = "CREATE INDEX by_day ON public.notes USING btree (day)";
    delete now.policy['public.notes_archive "mine"'];
    now.policy['public.orders "as in public.notes"'] = "permissive for select to anon using (true)";
    delete now.index["public.notes_archive_owner_idx"];
    now.column["public.notes_archive.secret"] = "text";
    now.grant["function public.notes_count() to anon"] = "execute";
    delete now.grant["table public.notes_archive to anon"];
    expect(compareDatabase(old, now).map((change) => change.what)).toEqual([
      "column public.notes_archive.secret", "grant function public.notes_count() to anon", "grant table public.notes_archive to anon",
      "index public.notes_archive_owner_idx", 'policy public.notes_archive "mine"', 'policy public.orders "as in public.notes"', "table public.notes",
    ]);
  });

  it("keeps what two readings agree on", () => {
    const second = after((record) => {
      record.column["public.orders.total"] = "by chance";
      delete record.index["public.orders_total_idx"];
    });
    const both = agreed(BEFORE, second);
    expect(both.column).toEqual({ "public.orders.id": "uuid, not null", "public.orders.total": "*" });
    expect(both.index).toBeUndefined();
  });

  it("knows again what the migrations name by the time of day", () => {
    const reading = (time: number) => after((record) => {
      record.table[`public.import_${time}`] = "owner postgres, row level security on";
      record.column[`public.import_${time}.id`] = "integer";
    });
    const both = agreed(reading(101500), reading(101730));
    expect(compareDatabase(both, reading(154210))).toEqual([]);
    const other = reading(154210);
    other.table["public.export_1"] = "owner postgres, row level security off";
    expect(compareDatabase(both, other).map((change) => change.what)).toEqual(["table public.export_1"]);
  });

  it("lists what looks unsafe, for the person", () => {
    expect(looksUnsafe({
      table: { "public.open": "owner postgres, row level security off", "public.kept": "owner postgres, row level security off", "public.fine": "owner postgres, row level security on", "inner.x": "owner postgres, row level security off" },
      grant: { "table public.open to anon": "select", "table inner.x to anon": "select", "function public.pay() to public": "execute" },
      policy: { 'public.fine "all"': "permissive for insert to public with check (true)", 'public.fine "read"': "permissive for select to public using (true)" },
      function: { "public.pay()": "returns void, sql, owner postgres, volatile, security definer, parallel u", "public.stamp()": "returns trigger, plpgsql, security definer", "public.quiet()": 'returns void, sql, security definer, set search_path=""' },
    }, ["public"])).toEqual([
      "Tables without row level security that clients have rights on: public.open",
      'Policies that let every client write (`true`): public.fine "all"',
      "Functions that run with their owner's rights and that anyone may call without signing in: public.pay()",
      "Functions that run with their owner's rights and set no search_path: public.pay()",
    ]);
  });
});

/** SQL a wrong migration could have, and what of it the comparison must name. */
const PLANTED: ReadonlyArray<[string, string, ...string[]]> = [
  ["a new table", "create table public.extra (id int)", "table public.extra"],
  ["a table that is gone", "drop table public.weather_reports", "table public.weather_reports"],
  ["a table's owner", "alter table public.plants owner to supabase_admin", "table public.plants"],
  ["row level security off", "alter table public.plants disable row level security", "table public.plants"],
  ["row level security forced", "alter table public.plants force row level security", "table public.plants"],
  ["a new column", "alter table public.plants add note text", "column public.plants.note"],
  ["a column's type", "alter table public.weather_reports alter rain_mm type real", "column public.weather_reports.rain_mm"],
  ["a column's default", "alter table public.plants alter water_every_days set default 8", "column public.plants.water_every_days"],
  ["a column that may be null", "alter table public.plants alter name drop not null", "column public.plants.name"],
  ["a constraint", "alter table public.plants drop constraint plants_name_check", "constraint public.plants plants_name_check"],
  ["a constraint's rule", "alter table public.plants drop constraint plants_name_check, add constraint plants_name_check check (char_length(name) between 1 and 81)", "constraint public.plants plants_name_check"],
  ["a foreign key's action", "alter table public.waterings drop constraint waterings_plant_id_fkey, add constraint waterings_plant_id_fkey foreign key (plant_id) references public.plants (id)", "constraint public.waterings waterings_plant_id_fkey"],
  ["an index", "drop index public.plants_owner_idx", "index public.plants_owner_idx"],
  ["an index's columns", "drop index public.plants_owner_idx; create index plants_owner_idx on public.plants (owner_id)", "index public.plants_owner_idx"],
  ["a policy's condition", 'alter policy "people see their plants" on public.plants using (true)', 'policy public.plants "people see their plants"'],
  ["a policy written another way", 'alter policy "people see their plants" on public.plants using ((select auth.uid()) = owner_id)', 'policy public.plants "people see their plants"'],
  ["a policy's roles", 'alter policy "people see their plants" on public.plants to authenticated', 'policy public.plants "people see their plants"'],
  ["a policy's command", 'drop policy "people see their plants" on public.plants; create policy "people see their plants" on public.plants for all using (auth.uid() = owner_id)', 'policy public.plants "people see their plants"'],
  ["a policy on stored files", 'drop policy "people read their photos" on storage.objects', 'policy storage.objects "people read their photos"'],
  ["a grant", "revoke select on public.care_tips from anon", "grant table public.care_tips to anon"],
  ["a grant on one column", "grant update (tip) on public.care_tips to dashboard_user", "grant column public.care_tips.tip to dashboard_user"],
  ["a grant on a function", "grant execute on function public.water_plant(uuid, public.watering_size) to anon", "grant function public.water_plant(plant uuid, amount public.watering_size) to anon"],
  ["a grant on a schema", "create schema inner_part; grant usage on schema inner_part to anon", "schema inner_part"],
  ["default privileges", "alter default privileges in schema public revoke select on tables from anon", "default privilege of supabase_admin in public on tables"],
  ["a function's body", "create or replace function public.create_profile() returns trigger language plpgsql security definer set search_path = '' as $$ begin return new; end; $$", "function body public.create_profile()"],
  ["a function's rights", "alter function public.create_profile() security invoker", "function public.create_profile()"],
  ["a function's search_path", "alter function public.create_profile() set search_path = public", "function public.create_profile()"],
  ["another function of the same name", "create function public.create_profile(a int) returns int language sql as 'select 1'", "function public.create_profile(a integer)"],
  ["a trigger", "drop trigger create_profile_after_signup on auth.users", "trigger auth.users create_profile_after_signup"],
  ["a trigger that is off", "alter table public.plants enable row level security; create trigger t before insert on public.plants for each row execute function public.create_profile(); alter table public.plants disable trigger t", "trigger public.plants t"],
  ["a view's query", "create or replace view public.thirsty_plants with (security_invoker = true) as select id, name from public.plants", "view public.thirsty_plants"],
  ["a view's rights", "alter view public.thirsty_plants set (security_invoker = false)", "view public.thirsty_plants"],
  ["a value of a type", "alter type public.watering_size rename value 'sip' to 'drop'", "type public.watering_size"],
  ["a sequence", "alter sequence public.care_tips_id_seq increment by 2", "sequence public.care_tips_id_seq"],
  ["a bucket that is public", "update storage.buckets set public = true where id = 'plant-photos'", "bucket plant-photos"],
  ["a bucket that is new", "insert into storage.buckets (id, name) values ('x', 'x')", "bucket x"],
  ["a publication", "alter publication supabase_realtime drop table public.waterings", "published table supabase_realtime public.waterings"],
  ["an extension", "create extension citext with schema extensions", "extension citext"],
  ["a role", "create role reader", "role reader"],
  ["a role's setting", "alter role authenticated set statement_timeout = '1min'", "setting role authenticated statement_timeout"],
  ["a comment PostgREST reads", "comment on table public.plants is 'x'", "comment table public.plants"],
  ["a rule", "create rule keep as on delete to public.plants do instead nothing", "rule public.plants keep"],
  ["a scheduled job", "create extension pg_cron; select cron.schedule('nightly', '0 3 * * *', 'select 1')", "scheduled job nightly"],
];

describe.skipIf(process.env.PRAXIS_ADOPT_E2E !== "1")("a change planted in a real Supabase (PRAXIS_ADOPT_E2E=1)", () => {
  const seen = new Map<string, string[]>();
  let first: DatabaseRecord;
  let again: DatabaseRecord;

  beforeAll(async () => {
    const root = await repository({}, { fixture: PLANTS });
    await withWorkspace(async (workspace) => {
      const copy = await workspace.copy(root);
      const cli = await findCli(workspace, copy, undefined);
      const outcome = await withStack(workspace, { copy, name: "planted", cli: cli.command, environment: {}, progress: () => undefined }, async (stack) => {
        first = await stack.readDatabase();
        const container = spawnSync("docker", ["ps", "--format", "{{.Names}}", "--filter", "name=supabase_db_praxis-adopt-planted"], { encoding: "utf8" }).stdout.trim();
        for (const [name, sql] of PLANTED) {
          // One session: the change is read before it is taken back.
          const { stdout, stderr, status } = spawnSync("docker", ["exec", "-i", container, "psql", "-X", "-q", "-U", "supabase_admin", "-d", "postgres"], { input: `\\set ON_ERROR_STOP 1\nbegin;\n${sql};\n${CATALOG_SQL}\nrollback;\n`, encoding: "utf8", maxBuffer: 1 << 28 });
          seen.set(name, status === 0 ? compareDatabase(first, parseCatalog(stdout)).map((change) => change.what) : [stderr]);
        }
        expect(await stack.reset()).toEqual([]);
        again = await stack.readDatabase();
        return { findings: [] };
      });
      expect(outcome.findings).toEqual([]);
    });
  }, 900_000);
  afterAll(cleanupScratch);

  it("is the same when the migrations are applied again", () => {
    expect(Object.keys(first).length).toBeGreaterThan(18);
    expect(compareDatabase(first, again)).toEqual([]);
  });

  it.each(PLANTED)("%s is seen", (name, _sql, ...expected) => {
    for (const what of expected) expect(seen.get(name)).toContain(what);
  });
});
