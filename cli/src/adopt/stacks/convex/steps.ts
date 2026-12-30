import type { FeatureStep } from "../../../cli/feature";
import { praxisVersion } from "../../../config/record";
import { FEATURE_NAME, RESERVED_FEATURES } from "../../../generators/names";
import { BEHAVIOUR } from "../../behaviour";
import { repositorySteps } from "../../folder";
import type { LogicReport } from "../../logic";
import { ADOPTION_FILE, ANSWERS_FILE, ChangedCommand, HandoverPlace } from "../../stack";
import { finishSteps, folderStep, outsideStep, recordSteps, ruleStep, tellSteps, waitingStep } from "../../steps";
import { FAILED, IDENTITY } from "./backend";
import type { ConvexDetected } from "./detect";
import type { ConvexPlan } from "./foundation";
import { featureOf } from "./functions";
import type { ConvexState } from "./state";

/* What the agent of a Convex project does, stage by stage. */

const EXAMPLE_TEST = [
  'import assert from "node:assert/strict";',
  'import { test } from "node:test";',
  "",
  "/** Calls a function by its path, as this user or as nobody. */",
  "async function call(name, args = {}, user) {",
  "  const response = await fetch(`${process.env.BASE_URL}/api/run/${name.replace(\":\", \"/\")}`, {",
  '    method: "POST",',
  `    headers: { "content-type": "application/json", ...(user && { "${IDENTITY}": JSON.stringify({ subject: user }) }) },`,
  '    body: JSON.stringify({ args, format: "json" }),',
  "  });",
  "  return { ...(await response.json()), status: response.status };",
  "}",
  "",
  'test("only its author can delete a message", async () => {',
  '  const { value: id } = await call("messages:send", { text: "hi" }, "ann");',
  '  const refused = await call("messages:remove", { id }, "ben");',
  `  assert.equal(refused.status, ${FAILED});`,
  '  assert.equal(refused.errorData.code, "FORBIDDEN");',
  "});",
].join("\n");

export function behaviourSteps(state: ConvexState): FeatureStep[] {
  const { app } = state;
  const empty = Object.entries(state.environment).filter(([, value]) => value === "").map(([name]) => name);
  return [
    ...folderStep(state),
    { file: ADOPTION_FILE, do: `"functions" has the ${state.functions.length} public functions found by reading the code, and "routes" the ${state.routes.length} HTTP routes. praxiflow adopt --next compares both with what a local backend has and names what is missing. Show the person the whole list.` },
    { file: ADOPTION_FILE, do: `Check "app": it builds with ${app.build ?? "no build command"} and is tested with ${app.test ?? "no command"}. Set one to null if it cannot run here and nothing else can take its place.${empty.length ? ` Give a test value under "environment" to the variables it needs: ${empty.join(", ")}. The local backend, the build and the tests get them. Never a real secret: the file is committed.` : ""} For tests that need a service, set app.test to a command that leaves them out by name, and list those names under "testsLeftOut"; they go in the decision record.` },
    {
      file: `${BEHAVIOUR}/<topic>.behaviour.mjs`,
      do: `Write tests of what the backend does today, for every public function and every HTTP route: as nobody, as the owner and as another user, with what it returns, whom it refuses and which arguments it does not take, even where that looks wrong. Use Node's own test runner and send every request to BASE_URL, which serves both: a function at /api/run/<file>/<function>, a route at its own path. The header ${IDENTITY} signs a request in as any user, with the claims you put in it; a project that keeps its own users (Better Auth, Convex Auth) signs up and in through its routes or functions instead. A function that throws answers ${FAILED} here, with errorData for a ConvexError and errorMessage, whose stack names files: check the first and not the second. Import nothing from the project: its files move later and the tests must not change. The database is empty at first; create what a test needs through the functions. Files run one after another. The tests run twice, each time on a new backend, and adopt records the shape of every answer: fields and types, never values. So make each function give its full answer: a record with all its fields filled, a list with six or more items, which also shows its order.`,
      code: EXAMPLE_TEST,
    },
    { do: "Subscriptions, scheduled jobs and calls to other services are not tested this way. Name for the person the ones that matter, and check the jobs by reading." },
    { do: "Commit, then run praxiflow adopt --next. It copies the committed project to a temporary folder without any .env file, and runs it there on a local Convex backend of its own, without an account: no deployment is touched. The first time, Convex downloads that backend." },
  ];
}

export function foundationSteps(state: ConvexState, plan: ConvexPlan, detected: Pick<ConvexDetected, "packageManager">): FeatureStep[] {
  const written = new Set(state.foundation);
  const waits = plan.later.some((item) => item.path === "convex/convex.config.ts");
  return [
    ...(plan.dependencies.length ? [{ file: "package.json", do: `Install the packages that were added (${plan.dependencies.join(", ")}): run ${detected.packageManager} install, and keep the lockfile it writes.` }] : []),
    ...(plan.versions.length ? [{ file: "package.json", do: `The new files are written for another major version of ${plan.versions.join(", ")}. If the build fails because of it, upgrade the package first, as a change of its own.` }] : []),
    { file: "convex/schema.ts", do: "Add these two tables inside defineSchema({ ... }), after the project's own, and change nothing else in the file. The new files keep the counters of rate limits and the results of repeated requests there.", code: plan.schema },
    ...(written.has("convex/convex.config.ts") ? [] : waits ? [{ file: "convex/convex.config.ts", do: 'Declare these two variables: defineApp({ env: { ... } }), with v from "convex/values". Both are optional, so no deployment needs them before a new function uses them. Do not declare another variable as required.', code: plan.variables }] : []),
    ...waitingStep(plan),
    { file: "convex/_generated", do: "Do not write this by hand, and do not run npx convex dev for it if that would push to a deployment. praxiflow adopt --next makes it on its local backend, says when the committed one is another, and where to copy the new one from." },
    { file: "the project's own linter and formatter", do: "If they do not accept a file this stage wrote, leave that file out in their settings. Do not correct or format it: praxiflow upgrade can bring a newer one only while it is as Praxis wrote it." },
    { do: "Change nothing else: no function uses the new files yet. Build, run the project's tests, commit everything, then run praxiflow adopt --next." },
  ];
}

/** ", such as convex/tools.ts -> convex/tools/handler.ts": where each file's logic could go. */
function featuresByFile(adopted: ConvexState["adopted"]): string {
  const files = Object.entries(adopted?.functions ?? {}).filter(([file, names]) => file !== "convex/http.ts" && Object.keys(names).length > 0).map(([file]) => file);
  return files.map((file) => {
    const name = featureOf(file);
    return `${file} -> convex/${RESERVED_FEATURES.has(name) || name.startsWith("_") ? `${name.replace(/^_+/, "")}_feature` : name}/handler.ts`;
  }).join("; ");
}

export function moveSteps(state: ConvexState, reference: string, detected?: Pick<ConvexDetected, "deployment" | "packageManager">): FeatureStep[] {
  const pm = detected?.packageManager ?? "npm";
  return [
    ruleStep(),
    { file: reference, do: "This folder has what Praxis writes for a new project with this configuration, to read and copy from; nothing in it belongs to the project. Read AGENTS.md and ARCHITECTURE.md there first. convex/examples is a generated feature: the shape new features take." },
    {
      file: "convex/<file>.ts, convex/<feature>/handler.ts",
      do: `A function's path is its file, and clients that are already out call it by that path. So every file with functions stays where it is and registers the same functions, public and internal, with the same builders, arguments and returns. What moves is the inside: the code of each handler, and everything that uses ctx.db, goes to the handler.ts of a feature, as plain exported functions. Do not register a function in a second file, or export it again from one: Convex would serve it by both paths. A file that begins with "use node" has only actions, which use no ctx.db: it can stay as it is, and its code must not go to a handler.ts, which queries and mutations load too. The features could be: ${featuresByFile(state.adopted)}. Join or split them where the code says otherwise. A folder's name is made of lowercase letters, digits and underscores (${FEATURE_NAME.source}). Move one feature at a time, and commit each.`,
      code: [
        "// convex/messages.ts: its path stays messages:remove",
        "export const remove = authedMutation({",
        '  args: { id: v.id("messages") },',
        "  handler: (ctx, args) => removeMessage(ctx, ctx.userId, args),",
        "});",
        "",
        "// convex/messages/handler.ts: the only file of the feature that uses ctx.db",
        'export async function removeMessage(ctx: MutationCtx, userId: string, { id }: { id: Id<"messages"> }) {',
        "  // the old handler's code, as it was",
        "}",
      ].join("\n"),
    },
    { file: "convex/lib, convex/utils, convex/helpers and the like", do: "Code that several features share and that does not use ctx.db goes to convex/_shared/: constants, errors, the project's own function builders and its sign-in, all as they are. Where Praxis has a file of that name (errors.ts, auth.ts, config.ts), give the project's another one. A helper that uses ctx.db goes to the handler.ts of the feature that owns its table; other features import it from there, and only from there. Nothing in _shared imports a feature, so function builders and a sign-in that look the caller up in a table of the project go to that handler.ts too, and the files that register functions import the builders from it." },
    { file: "convex/_shared/config.ts", do: "Read the project's variables here, under the names and with the defaults they have now, and pass the values on; only this file, convex/auth.config.ts and convex/convex.config.ts read the environment. Code outside convex/ that functions import, such as lib/, keeps what it reads too, but no check looks there: name it for the person. Declare each variable in convex/convex.config.ts as v.optional(v.string()). Only one that convex/auth.config.ts reads is declared as required, because Convex refuses a deployment without it already." },
    { file: "convex/schema.ts, convex/crons.ts, convex/http.ts", do: "Keep every table, field, index, job and route as it is. Add the comments the generators need where the reference has them (// @praxis:tables, // @praxis:crons, // @praxis:routes, and // @praxis:env in convex/convex.config.ts), the two clean-up jobs of the reference's crons.ts, and its GET /health route, which praxiflow verify asks for. A file the project does not have is copied whole." },
    { file: "convex/<feature>/handler.test.ts", do: "Every feature needs one. Move the project's own tests of the feature there and correct their imports, or begin one that calls a function through convex-test and checks what it does today. The generators add tests to this file, set up as convex/examples/handler.test.ts is, with convex/test.setup.ts; copy that file." },
    { file: "package.json", do: `Add the scripts and packages of the reference that are missing; install, and keep the lockfile. The project's own scripts stay, but for "lint", which also runs eslint convex tests, and "test", which also runs tests/ and convex/. Do not change a script that builds, starts or deploys the project.` },
    { file: "tests/, eslint.config.mjs, eslint.architecture.mjs, eslint-rules/, convex.json, convex/tsconfig.json, scripts/, docs/operations/manual-setup.md, .env.example", do: "Copy these from the reference, and merge where the project has its own. tests/ must be in the root tsconfig.json. The tests of the project need RATE_LIMIT_SECRET set to any text in the settings of Vitest: test.env. Change a copied test where it expects something this backend does not have, and no other way." },
    { file: "eslint-suppressions.json", do: "First correct every finding about the layers (praxis/no-..., no-restricted-..., @convex-dev/no-process-env). The rest are about how the old code works: missing validators and markers, .collect(), .filter(), a job at the top of the hour. Do not correct those: it would change what the backend does. Let ESLint write them down as what was there, so that it reports only new ones, and tell the person about them.", code: "npx eslint convex tests --suppress-all" },
    { file: "the project's own linter and formatter", do: `Leave out what Praxis writes and what must not change: ${BEHAVIOUR}/, praxis.*.json, ${ADOPTION_FILE}, ${ANSWERS_FILE}, .mcp.json, .cursor/mcp.json, .codex/config.toml, .agents/mcp_config.json, eslint.architecture.mjs, eslint-rules/, eslint-suppressions.json, convex/_generated/, and the files of convex/_shared/ and tests/ that Praxis wrote. In the feature folders (convex/*/) turn off rules about formatting and the order of imports: praxiflow add writes there in its own style, and stage 4 tries that. praxiflow verify runs the lint script when those files are there.` },
    { file: "the frontend", do: "It stays as it is. Correct only imports that name a file of convex/ that moved. api.<file>.<function> is what it was." },
    ...outsideStep(detected?.deployment ?? []),
    { file: ADOPTION_FILE, do: `Under "exclude", list the files of the reference the project keeps as its own or does without (now: ${state.exclude.join(", ")}). When a merge from another branch brings a new function, table, route or job, or changes one, name it under "merged", and leave its code as its author wrote it. Tell the person both.` },
    { do: `Run praxiflow adopt --next whenever you like: until everything passes it lists what is left, and changes nothing. Commit first. It compares the functions, tables, routes and jobs with the old backend's, runs the behaviour tests, compares every answer with what the old code gave (${ANSWERS_FILE}), then runs praxiflow verify --fast on a copy that has the Praxis records. Install with ${pm}, as before.` },
  ];
}

export function handoverSteps(state: ConvexState, commands: readonly ChangedCommand[] = [], place?: HandoverPlace<Pick<ConvexDetected, "deployment">>, logic?: LogicReport): FeatureStep[] {
  const own = state.exclude.some((item) => item.startsWith(".github/workflows/"));
  return [
    ...recordSteps(logic),
    { file: "AGENTS.md, CLAUDE.md, README.md", do: "Where the project had its own, join in what the reference folder's say about the layers, the generators and praxiflow verify. Correct the README where it names an old path or command." },
    ...(own ? [{ file: ".github/workflows/", do: "Add this step to the project's own CI, after its install step. Correct every step, and every file of your hosting, that names an old path.", code: `- run: npx --yes praxiflow@${praxisVersion()} verify --fast` }] : []),
    ...(!own && !state.folder ? [{ file: ".github/workflows/ci.yml", do: "Praxis's workflow deploys the main branch when the repository has the secret CONVEX_DEPLOY_KEY. Take its deploy job out if something else deploys the project." }] : []),
    ...(state.folder && place ? repositorySteps(state.folder, { backend: "a Convex backend", needs: "Node and the project's dependencies" }, place) : []),
    ...tellSteps(state, commands),
    ...(!state.folder && !state.exclude.some((item) => item.startsWith(".github/dependabot")) ? [{ file: ".github/dependabot.yml", do: `Tell the person that Dependabot opens pull requests with new versions every week when this file is on the default branch. If they do not want that, delete it and add it to "exclude" in praxis.config.json.` }] : []),
    ...(state.unchecked?.length ? [{ do: `Tell the person that these public functions take any arguments, because they declare none: ${state.unchecked.join(", ")}. They stay as they are; a validator is a change of its own.` }] : []),
    { do: "Commit, then run praxiflow adopt --next. In a copy, it runs praxiflow verify in full (a local Convex backend takes the project and answers), then adds a resource and functions and verifies again. When all of it passes, the adoption is finished." },
  ];
}

export const finishedSteps = (undecided: LogicReport["functions"] = []): FeatureStep[] => [
  ...finishSteps(undecided),
  { do: "Set RATE_LIMIT_SECRET on each deployment (npx convex env set RATE_LIMIT_SECRET <openssl rand -hex 32>) before a function that praxiflow add writes is released: it limits its callers and fails without it. Nothing that was there needs it." },
  { file: "convex/_shared/auth.ts", do: "Ask the person before the first function that praxiflow add writes is released: its requireUser trusts the caller's token alone and stores tokenIdentifier as the owner. Compare that with the project's own sign-in. Where that also asks for a session, or stores another id, a new function would answer somebody who has signed out, and would not find the rows of the old ones. Then let requireUser do what the project's own does, or make the new function with the project's builder." },
  { file: `${BEHAVIOUR}/`, do: "Nothing runs these tests from now on: adopt gave them a local backend and an address that signs requests in. Tell the person they can stay, as the record of what the old code did, or go." },
  { do: "New functions go in the feature folders: praxiflow add function writes them. The files with the old paths only register what was there." },
];
