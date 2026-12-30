import type { FeatureStep } from "../../../cli/feature";
import { BEHAVIOUR } from "../../behaviour";
import { repositorySteps } from "../../folder";
import type { LogicReport } from "../../logic";
import { ADOPTION_FILE, ANSWERS_FILE, ChangedCommand, FoundationPlan, HandoverPlace } from "../../stack";
import { finishSteps, folderStep, outsideStep, recordSteps, ruleStep, tellSteps, waitingStep } from "../../steps";
import { DATABASE } from "./database";
import { CONFIG, FUNCTIONS, MIGRATIONS, SupabaseDetected } from "./detect";
import { LOCK_COMMAND } from "./checks";
import { verifyJob } from "./foundation";
import type { SupabaseState } from "./state";

/* What the agent of a Supabase project does, stage by stage. */

/** What a behaviour test looks like. */
const EXAMPLE_TEST = [
  'import assert from "node:assert/strict";',
  'import process from "node:process";',
  'import { test } from "node:test";',
  "",
  "// BASE_URL is what adopt records and compares; SUPABASE_URL is the same Supabase, to make users and data.",
  "const { BASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env;",
  "",
  "async function signIn(email) {",
  "  const service = { apikey: SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, \"content-type\": \"application/json\" };",
  '  const user = { email, password: "only-for-tests-1", email_confirm: true };',
  '  await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, { method: "POST", headers: service, body: JSON.stringify(user) });',
  '  const answer = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: SUPABASE_ANON_KEY, "content-type": "application/json" }, body: JSON.stringify(user) });',
  "  return (await answer.json()).access_token;",
  "}",
  "",
  'test("a signed-in user sees only their own orders", async () => {',
  '  const token = await signIn("someone@example.com");',
  "  const response = await fetch(`${BASE_URL}/rest/v1/orders?select=*`, { headers: { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${token}` } });",
  "  assert.equal(response.status, 200);",
  "  assert.deepEqual(await response.json(), []);",
  "});",
].join("\n");

export function behaviourSteps(state: SupabaseState): FeatureStep[] {
  const { tests } = state;
  const empty = Object.entries(state.environment).filter(([, value]) => value === "").map(([name]) => name);
  return [
    ...folderStep(state),
    { file: ADOPTION_FILE, do: `Complete "routes". It has one line for each of the ${state.routes.length} Edge Functions, with the method ALL, which stands for every method. Read each function and write what it answers in its place: one line for each method, and for each path below its own ("GET /functions/v1/<name>/:id"). Add the tables, views and RPCs clients use most ("GET /rest/v1/<table>", "POST /rest/v1/rpc/<function>"), and those whose access rules matter most. Then show the person the whole list and ask whether anything is missing.` },
    { file: ADOPTION_FILE, do: `Check "tests": the functions' own tests run with ${tests.functions ?? "no command"}, and supabase test db runs ${tests.database.join(", ") || "nothing"}.${empty.length ? ` Give a test value under "environment" to the variables that need one: ${empty.join(", ")}. Never a real secret, and never the address of a real service: the file is committed, and the functions run with these values.` : ""} Decide with the person what happens to calls to a provider. Where a variable holds the provider's address, give it that of a small server the test starts itself, and record a success. Where the address is written in the code, the tests do reach the real provider, with your made-up key: that is a request it refuses, so send nothing there that could count, cost or reach a person, record the refusal, and say so in the route's "note". List tests that cannot run here under "testsLeftOut"; they go in the decision record.` },
    {
      file: `${BEHAVIOUR}/<topic>.behaviour.mjs`,
      do: "Write tests of what the project does today, over HTTP: every route of the list as nobody, as a signed-in user, as another user, and with the service role where that matters; the status, the body, the headers, and the errors, even where an answer looks wrong. Use Node's own test runner. Send what is tested to BASE_URL, and only the making of users and data to SUPABASE_URL. The keys are in SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY, the emails the stack sent at MAILPIT_URL, and your test values under their own names. Import nothing from the project: its files move later and the tests must not change. The database is what the migrations make of an empty one. The tests run twice, each time on a new one, and adopt records the shape of every answer: fields, types, content type and headers, never values. So make each route give its full answer: a record with all its fields filled, a list with six or more items, which also shows its order.",
      code: EXAMPLE_TEST,
    },
    { do: `Commit, then run praxiflow adopt --next. It copies the committed project to a temporary folder without any .env file, starts a Supabase of its own there (another project_id, free ports, linked to nothing), applies the migrations and runs the tests against the old code. It also reads the whole database from its catalogs, every table, column, constraint, index, policy, grant, function and trigger, and records it in ${ANSWERS_FILE}. This takes some minutes and about 2 GB of memory in Docker.` },
  ];
}

/** What looks unsafe is told, never fixed. */
const unsafeStep = ({ unsafe }: SupabaseState): FeatureStep[] =>
  (unsafe?.length ? [{ do: `Tell the person that these were there before the adoption and look unsafe. They stay as they are: change none of them now. Each is a change of its own, for later.\n${unsafe.map((item) => `- ${item}.`).join("\n")}` }] : []);

export function foundationSteps(state: SupabaseState, plan: FoundationPlan): FeatureStep[] {
  return [
    ...unsafeStep(state),
    ...waitingStep(plan),
    { do: "Change nothing that runs: no function uses the new files yet, and the database gets no migration. Run the project's own tests and checks, commit everything, then run praxiflow adopt --next." },
  ];
}

export function moveSteps(state: SupabaseState, reference: string, detected?: Pick<SupabaseDetected, "deployment" | "packageManager" | "codeSearches">): FeatureStep[] {
  const pm = detected?.packageManager ?? "npm";
  const names = Object.keys(state.adopted.functions);
  return [
    ruleStep(),
    { do: `The database is not part of this stage. Add no migration, edit none, and leave every policy, grant and database function as it is. In ${CONFIG} no setting changes, verify_jwt least of all. adopt compares the whole database, ${CONFIG} and the names of the functions with what they were, and any difference stops the stage.` },
    { file: reference, do: `This folder has what Praxis writes for a new project with this configuration, to read and copy from; nothing in it belongs to the project. Read AGENTS.md and ARCHITECTURE.md there first. ${FUNCTIONS}/examples, health and webhook_example are generated functions: the shape every function takes.` },
    { file: `${FUNCTIONS}/<name>/`, do: `Work on one function at a time, and commit each. A folder's name is the function's public address, so all ${names.length} keep theirs, hyphens included. Each gets index.ts, which reads the configuration, makes the clients and hands the request on (Deno.serve under import.meta.main), handler.ts with what the function does, its dependencies given as arguments, and a test beside them. Split a file that does several things into more files of the same folder. When a function is split like this already, only wire it. Check who calls in the same way and at the same point as today.` },
    { file: `${FUNCTIONS}/_shared/config.ts`, do: "Only this file reads Deno.env. Move every other read here, or pass denoEnv() on from index.ts and read from that. A variable keeps its name, its default and what happens when it is missing: requireEnv throws, so use it only where the old code failed too, and with the same answer." },
    ...(detected?.codeSearches.length ? [{ file: detected.codeSearches.join(", "), do: "These files of the project search the functions' code for Deno.env, to know which variables it reads. After the step before, they find almost nothing, and say that all is well. Correct what they search for, and compare the names they find with those they found on the old code (git show <commit>:<file> prints it)." }] : []),
    { file: `${FUNCTIONS}/_shared/`, do: "Code that several functions use goes here, one file for each system it talks to or each thing it does. No function imports a file of another function: move what they share. Where a file of the reference has the name of one of yours, keep both: put its exports beside yours, because praxiflow add function writes code that uses them. The two clients of clients.ts keep no session and send no other headers than the caller's: a client that is made with a schema, headers or a fetch of its own keeps them. New code uses the error format of http.ts; your functions keep the answers they give." },
    { file: `${FUNCTIONS}/deno.json, deno.lock`, do: `Praxis formats, lints, checks and tests the functions with this one file. Copy it from the reference and merge yours in: the imports of your root deno.json and of the functions' own files, in the versions they have now, your lint rules and your compiler options. Keep the @std/assert line and the "fmt" part, which generated code is written for. Write the lockfile again: ${LOCK_COMMAND}. The last word is the package of that line, which none of your tests may import yet. Each function keeps its own import map in ${CONFIG}, which is what runs; a function that now uses _shared/clients.ts needs @supabase/supabase-js in it. A root deno.json stays for the rest of the repository; when a deno test of yours reads it, add that line to its imports too, or the first generated test breaks that command.` },
    { do: `Then run deno fmt --config ${FUNCTIONS}/deno.json once and commit that on its own, so that the change of layout can be read. It formats more than TypeScript: first list the styles, pages and scripts a function serves, and files another tool generates, under "exclude" of "fmt", and put // deno-fmt-ignore before a css, html or sql template, whose text it would change. Correct what deno lint and deno check say with types and names, never with other behaviour. A rule that cannot be met without that goes into "lint" of deno.json, with the reason.` },
    { file: CONFIG, do: "Add these two lines at the end, and change nothing else but the paths of files that moved.", code: "# praxiflow add function inserts each new [functions.<name>] block above this line.\n# @praxis:functions" },
    { file: "supabase/.env.example", do: "List every variable the functions read, each with a comment that says what it is, and no value that is a secret. praxiflow verify gives the names in it a value made up for the run." },
    { file: "types/database.ts", do: "Make it from the migrations, with a local stack running: supabase start, then supabase gen types --lang typescript --schema public > types/database.ts. No function has to use it." },
    { file: "package.json", do: `Copy it from the reference, or merge its scripts and its pinned supabase and deno into yours, run ${pm} install and commit the lockfile. Add node_modules/ to .gitignore. Beside a package.json Deno looks for packages in node_modules, so give a deno.json of yours that stays at the root the line \"nodeModulesDir\": \"none\", or its deno test fails. Your own commands stay: adopt lists every line that starts, tests or deploys the project and is not what it was.` },
    { file: "test/behaviour/", do: "Leave it as it is. If your own deno lint or deno fmt covers it, leave it out there." },
    ...outsideStep(detected?.deployment ?? []),
    { file: ADOPTION_FILE, do: `Under "exclude", list the files of the reference the project keeps as its own or does without. Now these are on it: ${state.exclude.join(", ")}. They are Praxis's example functions, and its foundation migration with what works only with that: it makes a schema named private and takes every right on it away, which is not for an adoption to decide. Without it praxiflow add function --auth public is refused, and says how to add it. Its CI workflow is left out because its last job deploys. Praxis's scripts/ and docs/operations/ are yours to take or to exclude; without scripts/deploy.sh and scripts/deploy-check.sh, the scripts "deploy" and "deploy:check" of package.json have nothing to run, and are not asked for. Tell the person what you exclude.` },
    { do: `Run praxiflow adopt --next whenever you like: until everything passes it lists what is left, and changes nothing. Commit first. It compares the database, runs the behaviour tests, compares every answer with what the old code gave (${ANSWERS_FILE}), then runs praxiflow verify --fast on a copy that has the Praxis records. If tests moved or their command changed, correct "tests" in ${ADOPTION_FILE}.` },
  ];
}

export function handoverSteps(state: SupabaseState, commands: readonly ChangedCommand[] = [], place?: HandoverPlace<SupabaseDetected>, logic?: LogicReport): FeatureStep[] {
  const workflows = (place?.detected.deployment ?? []).filter((file) => file.startsWith(".github/workflows/"));
  return [
    ...recordSteps(logic),
    { file: "AGENTS.md, CLAUDE.md, README.md", do: "Where the project had its own, join in what the reference folder's say about the layers, the generators and praxiflow verify. Correct the README where it names an old path or command." },
    { file: ".mcp.json, .cursor/mcp.json, .codex/config.toml, .agents/mcp_config.json", do: "Where the project had its own of one of these, Praxis left it as it is: add the servers praxis-docs and praxiflow of the reference folder's file beside yours. AGENTS.md tells agents that they are there." },
    ...(state.folder ? [] : [{ file: workflows.join(", ") || ".github/workflows/praxis.yml", do: `${workflows.length ? "Add this job to the project's own CI" : "The project has no CI. Add this workflow, with a name and \"on: pull_request\", if the person wants one"}. It needs Docker, which GitHub's Linux runners have. Correct every step, and every file of your hosting, that names an old path.`, ...(place ? { code: verifyJob(place.foundation).trimEnd() } : {}) }]),
    ...(state.folder && place ? repositorySteps(state.folder, { backend: "a Supabase backend", needs: "Docker, for a Supabase of its own" }, place) : []),
    ...unsafeStep(state),
    ...tellSteps(state, commands),
    { do: "Commit, then run praxiflow adopt --next. In a copy, it runs praxiflow verify in full (a Supabase of its own, the pgTAP suites, the functions served), then adds a function of every kind, a table, an RPC and a migration, and verifies again. When all of it passes, the adoption is finished." },
  ];
}

export const finishedSteps = (undecided: LogicReport["functions"] = []): FeatureStep[] => [
  ...finishSteps(undecided),
  { do: `Nothing in the database changes with the next deployment: the last file in ${MIGRATIONS} is the one that was the last before. Deploy the functions the way you always do, and look at their logs once.` },
];

/** What a new project has, and what looks unsafe here: both stay as they are. */
export const keptItems = ({ unsafe }: Pick<SupabaseState, "unsafe">): string[] => [
  "Praxis's foundation migration: rate limits and idempotency keys kept in the database, in a schema named `private` (`supabase/migrations/*_foundation.sql`)",
  "A verifier from `_shared/auth.ts` in every function with `verify_jwt = false`; old functions check their callers the way they did",
  "The error envelope of `_shared/http.ts` in the functions that were there before; new ones use it",
  "A list of allowed origins (`ALLOWED_ORIGINS`) instead of `Access-Control-Allow-Origin: *`",
  "The header that says what a migration does, why, and whether it can be undone; new migrations have it",
  "A public function without a limit answers as often as it is asked, and calls to providers have the time limits they had: no test shows either",
  ...(unsafe ?? []).map((item) => `Looks unsafe, and was there before. ${item}`),
];

export const DATABASE_DECISION = `The database is what it was: \`praxiflow adopt\` read every table, column, constraint, index, policy, grant, function, trigger, bucket, publication and extension from the catalogs before and after, and compared them. Changes that were accepted are below, for the route \`${DATABASE}\`.`;
