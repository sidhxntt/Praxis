import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { detect } from "../../../../src/adopt/detect";
import { handOver, writeReference } from "../../../../src/adopt/handover";
import { readProject } from "../../../../src/adopt/repository";
import type { ConvexDetected } from "../../../../src/adopt/stacks/convex/detect";
import { ConvexPlan, planConvex } from "../../../../src/adopt/stacks/convex/foundation";
import { readFunctions } from "../../../../src/adopt/stacks/convex/functions";
import { CONVEX } from "../../../../src/adopt/stacks/convex/index";
import type { ConvexState } from "../../../../src/adopt/stacks/convex/state";
import { asConfigV4 } from "../../../../src/config/resolver";
import { validateConfig } from "../../../../src/config/schema";
import { expectedConvexGenerated } from "../../../../src/generators/convex/codegen";
import { repository, write as writeFiles } from "../../helpers";

/*
 * The agent's work on the flat Convex fixture, done by hand: the code moved
 * into features (fixtures/flat-adopted), and the files the steps say to copy
 * from the reference folder and merge. It reads those from the reference, so a
 * change of the template shows here instead of leaving an old copy.
 */

export const FIXTURES = path.resolve(__dirname, "fixtures");
export const FLAT = path.join(FIXTURES, "flat");
export const TEST_VALUES: Readonly<Record<string, string>> = { HOOK_SECRET: "for-tests-only", LOGIN_ISSUER_URL: "https://login.praxis-adopt.invalid" };

/** What the tests need of the lockfile npm would write; those that install get a real one. */
export const LOCK = `${JSON.stringify({ packages: { "node_modules/convex": { version: "1.52.0" }, "node_modules/convex-test": { version: "0.0.76" } } })}\n`;

/** The flat fixture as a committed repository, with these files changed. */
export const toolshed = (changes: Readonly<Record<string, string | null>> = {}, options: Parameters<typeof repository>[1] = {}): Promise<string> =>
  repository({ "package-lock.json": LOCK, ...changes }, { fixture: FLAT, ...options });

function edit(text: string, pairs: ReadonlyArray<[string | RegExp, string]>): string {
  return pairs.reduce((result, [from, to]) => {
    if (result.split(from).length !== 2) throw new Error(`This is not there once any more: ${String(from)}`);
    return result.replace(from, () => to);
  }, text);
}

/** convex/_generated, as Convex 1.52 writes it for the code that is there. */
export async function generated(root: string): Promise<void> {
  for (const [file, text] of Object.entries(await expectedConvexGenerated(root))) writeFileSync(path.join(root, file), text);
}

/** Stage 2: the two tables. The files are there already. */
export async function mergeFoundation(root: string, plan: Pick<ConvexPlan, "schema">): Promise<void> {
  const schema = path.join(root, "convex/schema.ts");
  writeFileSync(schema, edit(readFileSync(schema, "utf8"), [["\n});\n", `\n${plan.schema}\n});\n`]]));
  await generated(root);
}

/** Stage 3. */
export async function moveCode(root: string, ref: string): Promise<void> {
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const reference = (file: string) => readFileSync(path.join(ref, file), "utf8");
  const write = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };

  for (const file of ["convex/lib", "convex/loans.test.ts"]) rmSync(path.join(root, file), { recursive: true });
  cpSync(path.join(FIXTURES, "flat-adopted"), root, { recursive: true });
  for (const file of ["tests", "eslint-rules", "scripts", "docs/operations", "eslint.config.mjs", "eslint.architecture.mjs", "convex.json", "convex/tsconfig.json", "convex/test.setup.ts"]) cpSync(path.join(ref, file), path.join(root, file), { recursive: true });

  write("convex/_shared/config.ts", edit(read("convex/_shared/config.ts"), [["/** CORS_ALLOWED_ORIGINS as a list", "/** The key the box at the door sends. Undefined when it is not set, as it always was. */\nexport const boxKey = (): string | undefined => env.HOOK_SECRET;\n\n/** CORS_ALLOWED_ORIGINS as a list"]]));
  // auth.config.ts reads the issuer, so Convex refuses a deployment without it already.
  write("convex/convex.config.ts", edit(read("convex/convex.config.ts"), [["    // @praxis:env", "\n    // The login provider (convex/auth.config.ts).\n    LOGIN_ISSUER_URL: v.string(),\n\n    // The key the box at the shed's door sends in X-Box-Key.\n    HOOK_SECRET: v.optional(v.string()),\n    // @praxis:env"]]));
  write("convex/http.ts", edit(read("convex/http.ts"), [
    ['import { httpAction } from "./_generated/server";\n', 'import { httpAction } from "./_generated/server";\nimport { boxKey } from "./_shared/config";\nimport { handleHttp, json } from "./_shared/http";\n'],
    ["process.env.HOOK_SECRET", "boxKey()"],
    ["\nexport default http;", `\n${/\/\/ @praxis:auth public liveness[\s\S]*?\n\}\);\n/.exec(reference("convex/http.ts"))![0]}\n// @praxis:routes\n\nexport default http;`],
  ]));
  write("convex/crons.ts", edit(read("convex/crons.ts"), [["\nexport default crons;", `\n${/crons\.hourly\([\s\S]*(?=\nexport default)/.exec(reference("convex/crons.ts"))![0]}\nexport default crons;`]]));

  const ours = JSON.parse(read("package.json")) as Record<string, Record<string, string>>;
  const theirs = JSON.parse(reference("package.json")) as Record<string, Record<string, string>>;
  ours.scripts = { ...theirs.scripts, ...ours.scripts, lint: theirs.scripts.lint.replace("eslint .", "eslint convex tests") };
  for (const field of ["dependencies", "devDependencies"]) {
    for (const [name, version] of Object.entries(theirs[field])) if (!ours.dependencies[name] && !ours.devDependencies[name]) ours[field][name] = version;
    ours[field] = Object.fromEntries(Object.entries(ours[field]).sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  if (theirs.overrides) ours.overrides = theirs.overrides;
  write("package.json", `${JSON.stringify(ours, null, 2)}\n`);
  write("tsconfig.json", edit(read("tsconfig.json"), [['"include": ["convex", "web", ', '"include": ["convex", "tests", "web", ']]));
  write("vitest.config.ts", edit(read("vitest.config.ts"), [['test: { include: ["**/*.test.ts"] }', 'test: {\n    include: ["**/*.test.ts"],\n    testTimeout: 60_000,\n    env: { RATE_LIMIT_SECRET: "test-only-rate-limit-secret-not-for-deployments" },\n  }']]));
  write(".env.example", `${read(".env.example")}\n${reference(".env.example").slice(reference(".env.example").indexOf("# ── Rate limiting"))}`);
  write(".gitignore", `${read(".gitignore")}coverage\n`);
  await generated(root);
}

/** The state as it is after stage 1, without having run anything. */
export async function recordedState(root: string, stage: ConvexState["stage"] = "foundation"): Promise<{ state: ConvexState; plan: ConvexPlan; detected: ConvexDetected }> {
  const detected = (await detect(root)).detected as ConvexDetected;
  const config = asConfigV4(validateConfig(CONVEX.propose(detected)));
  const start = CONVEX.begin(detected, config, "0123456789abcdef", "2.7.0");
  const { made } = readFunctions((await readProject(root)).files);
  const scripts = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).scripts as Record<string, string>;
  const state: ConvexState = { ...start, stage, environment: { ...TEST_VALUES }, adopted: { functions: made }, unchecked: ["tools:catalogue"], started: { environment: Object.keys(TEST_VALUES), scripts: { build: scripts.build, start: scripts.start, release: scripts.release } } };
  return { state, detected, plan: await planConvex(root, validateConfig(config), state) };
}

/** The flat fixture, adopted by hand and given its records, without installing anything. */
export async function adoptedByHand(folder?: string): Promise<{ root: string; state: ConvexState; plan: ConvexPlan; reference: string; records: string[] }> {
  const root = await toolshed({}, { folder });
  const { state: start, plan, detected } = await recordedState(root);
  await writeFiles(root, Object.fromEntries([...plan.files].map(([file, { contents }]) => [file, contents.toString("utf8")])));
  await mergeFoundation(root, plan);
  const state: ConvexState = { ...start, stage: "move", foundation: [...plan.files.keys()], exclude: CONVEX.exclude(detected, plan.tree) };
  const reference = await writeReference(root, state);
  await moveCode(root, reference);
  return { root, state, plan, reference, records: [...(await handOver(root, state)).keys()].sort() };
}

/** The functions this move wrote a little anew, so a person is asked to read them. */
export const TO_READ = ["a function without a name", "boxKey", "earningsOf", "get", "putInBox", "set", "totals", "totalsOf"];
