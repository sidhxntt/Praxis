import path from "node:path";
import type { PraxisConfig } from "../../../config/schema";
import type { AdoptedConvex } from "../../../foundation/types";
import type { Tree } from "../../../lifecycle/tree";
import { composeServed, planFiles } from "../../foundation";
import { packageImports, withPackages } from "../../node";
import type { FoundationPlan } from "../../stack";
import { ConvexState, deployedValues } from "./state";

/*
 * What Praxis adds to a Convex project. A new project comes with an example
 * feature (convex/notes, with a webhook and a provider) and with variables a
 * deployment must have; an adopted one gets neither, so the template's files
 * are changed here before they are planned or written to the reference.
 */

export interface ConvexPlan extends FoundationPlan {
  /** The two tables of convex/_shared, as text for convex/schema.ts. */
  schema: string;
  /** The variables convex/_shared reads, as text for convex/convex.config.ts. */
  variables: string;
}

/** Replaces text that must be in the template once, so a change of the template is noticed. */
function edited(tree: Tree, file: string, pairs: ReadonlyArray<[string | RegExp, string]>): void {
  const written = tree.get(file);
  if (!written) return;
  let text = written.contents.toString("utf8");
  for (const [from, to] of pairs) {
    if (text.split(from).length !== 2) throw new Error(`The Convex template's ${file} no longer has this once: ${String(from)}`);
    text = text.replace(from, () => to);
  }
  tree.set(file, { ...written, contents: Buffer.from(text) });
}

const TABLES = /\n {2}\/\/ ── Foundation tables[\s\S]*?(?=\n {2}\/\/ ── Feature tables)/;
const VARIABLES = [
  "    // Server secret mixed into every rate-limit subject hash (32+ characters). A",
  "    // function that limits its callers fails with config_missing until it is set.",
  "    RATE_LIMIT_SECRET: v.optional(v.string()),",
  "",
  "    // Comma-separated browser origins allowed to call the HTTP routes that use",
  "    // convex/_shared/http.ts. Empty or unset: no cross-origin access.",
  "    CORS_ALLOWED_ORIGINS: v.optional(v.string()),",
  "    // @praxis:env",
].join("\n");

const adoptedPaths = (adopted: AdoptedConvex | undefined): string[] =>
  Object.entries(adopted?.functions ?? {}).flatMap(([file, names]) => Object.keys(names).filter((name) => !name.includes(" ")).map((name) => `${file.replace(/^convex\//, "")}:${name}`)).sort();

/** The template's files for a project that had functions before: without the example, with nothing a deployment must have, and with tests that hold only new functions to the rules for new functions. */
export function forAdoption(template: Tree, state: Pick<ConvexState, "adopted" | "environment">): Tree {
  const tree: Tree = new Map([...template].filter(([file]) => !file.startsWith("convex/notes/")));
  edited(tree, "convex/schema.ts", [
    [/export const reviewStatus = [\s\S]*?\n\);\n\n/, ""],
    [/ {2}\/\/ notes: the example feature[\s\S]*?(?= {2}\/\/ @praxis:tables)/, ""],
  ]);
  edited(tree, "convex/convex.config.ts", [[/ {4}\/\/ Auth provider \(convex\/auth\.config\.ts\)[\s\S]*? {4}\/\/ @praxis:env/, VARIABLES]]);
  edited(tree, "convex/http.ts", [
    [/\/\/ @praxis:auth webhook\nhttp\.route\(\{[\s\S]*?\n\}\);\n\n/, ""],
    ['import { internal } from "./_generated/api";\n', ""],
    ['import { verifyWebhookSecret } from "./_shared/auth";\nimport { requireEnv } from "./_shared/config";\n', ""],
    ["import { handleHttp, json, parseJson, readJsonText } from", "import { handleHttp, json } from"],
    ['import { enforceRateLimitFromAction } from "./_shared/rateLimit";\nimport { parseReviewEvent } from "./notes/handler";\n', ""],
  ]);
  edited(tree, "convex/_shared/config.ts", [["  notes: limitsFile.notes,\n", ""]]);
  edited(tree, "convex/_shared/limits.json", [
    [/ {4}"notes\.create"[\s\S]*?"webhooks\.review".*\n/, '    "default": { "windowSeconds": 60, "limit": 60 }\n'],
    [/ {2}"notes": .*\n/, ""],
  ]);
  edited(tree, "convex/CHANGES.md", [
    ["## 0001 — foundation and notes", "## 0001 — foundation tables"],
    [/- \*\*What:\*\* `rateLimits`[\s\S]*?indexes\.\n/, "- **What:** `rateLimits` and `idempotencyKeys` (private tables of\n  `convex/_shared/`), with their indexes. The other tables are from before the\n  project adopted Praxis.\n"],
    ["the project's starting contract", "the rate limiter and the idempotency store of new functions"],
  ]);
  edited(tree, "convex/tsconfig.json", [[/^ {4}"noUncheckedIndexedAccess": true,\n {4}"noFallthroughCasesInSwitch": true,\n {4}"noImplicitOverride": true,\n/m, ""]]);
  edited(tree, "tsconfig.json", [[/^ {4}"noUncheckedIndexedAccess": true,\n/m, ""]]);
  edited(tree, ".env.example", [
    [/# ── Auth provider \(required\)[\s\S]*?(?=# ── Rate limiting)/, ""],
    ["# ── Rate limiting (required) ─", "# ── Rate limiting (optional) ─"],
    [/# ── Example webhook \(required[\s\S]*?(?=# ── CORS)/, ""],
    [/# ── Example review provider[\s\S]*?(?=# Capabilities and generators)/, ""],
  ]);
  edited(tree, "vitest.config.mts", [
    [/ {6}AUTH_ISSUER_URL: .*\n {6}AUTH_APPLICATION_ID: .*\n/, ""],
    [/ {6}WEBHOOK_SECRET: .*\n/, ""],
  ]);
  edited(tree, "scripts/local-backend-check.sh", [
    [/"\$CONVEX" env set AUTH_ISSUER_URL[\s\S]*?(?="\$CONVEX" env set RATE_LIMIT_SECRET)/, deployedValues(state).map(([name, value]) => `"$CONVEX" env set ${name} '${value.replace(/'/g, "'\\''")}' < /dev/null > /dev/null\n`).join("")],
    [/"\$CONVEX" env set WEBHOOK_SECRET.*\n/, ""],
  ]);
  // A frontend beside convex/ has a linter of its own.
  edited(tree, "scripts/verify.sh", [['"$BIN/eslint" .\n', '"$BIN/eslint" convex tests\n']]);
  edited(tree, "docs/operations/manual-setup.md", [
    [/Convex verifies the JWT each client sends[\s\S]*?(?=- \[ \] In the frontend)/, "The project brought its own sign-in. Write here what must be set up for it in each\ndeployment: the provider, its variables and where their values come from.\n\n"],
    [/- \[ \] Review provider \(the example webhook\)[\s\S]*?(?=- \[ \] For each webhook)/, ""],
  ]);
  // Its typed cases need a file that is there.
  const rules = tree.get("tests/architecture-rules.test.ts");
  if (rules) tree.set("tests/architecture-rules.test.ts", { ...rules, contents: Buffer.from(rules.contents.toString("utf8").split('realFile("notes/queries.ts")').join('realFile("_shared/auth.ts")')) });
  edited(tree, "tests/foundation.test.ts", [
    ['const PRIVATE_TABLE_FILES = ["_shared/rateLimit.ts", "_shared/idempotency.ts"];\n', `const PRIVATE_TABLE_FILES = ["_shared/rateLimit.ts", "_shared/idempotency.ts"];\n/**\n * Functions from before the project adopted Praxis. They keep their arguments and\n * their own access rules, so only the others are held to the rules for new ones.\n */\nconst ADOPTED: ReadonlySet<string> = new Set([\n${adoptedPaths(state.adopted).map((item) => `  ${JSON.stringify(item)},\n`).join("")}]);\n`],
    ["      if (fn?.isPublic && (fn.isQuery || fn.isMutation || fn.isAction)) found.push({ file, name, fn });\n", "      if (ADOPTED.has(`${file}:${name}`)) continue;\n      if (fn?.isPublic && (fn.isQuery || fn.isMutation || fn.isAction)) found.push({ file, name, fn });\n"],
    // The project's code may be written with other quotes, and may keep a table that nothing uses any more.
    ["function read(file: string): string {", '/** Whether a source names this table, in whatever quotes. */\nconst names = (source: string, table: string) => ["\'", \'"\', "`"].some((quote) => source.includes(quote + table + quote));\n\nfunction read(file: string): string {'],
    ['      const owners = handlers.filter((file) => read(file).includes(`"${table}"`));\n', '      if (!sourceFiles().some((file) => !file.endsWith(".test.ts") && names(read(file), table))) continue;\n      const owners = handlers.filter((file) => names(read(file), table));\n'],
    ['&& read(file).includes(`"${table}"`))) {', "&& names(read(file), table))) {"],
    ['expect(read(file).includes(`"${table}"`), `${file} names', "expect(names(read(file), table), `${file} names"],
    ["async function publicFunctions() {", "/** The public functions that are new since the adoption. */\nasync function publicFunctions() {"],
    ['  it("there is at least one, and each declares args and returns validators"', '  it("each declares args and returns validators"'],
    ["    expect(functions.length).toBeGreaterThan(0);\n", ""],
    // doctor --architecture checks the routes, and knows the old ones.
    [/\n {2}it\("each HTTP route carries a @praxis:auth marker"[\s\S]*?\n {2}\}\);\n/, ""],
    [/\n {2}it\("answers rate_limited once a user exceeds the notes\.create policy"[\s\S]*?\n {2}\}\);\n/, ""],
    [/ {2}const secret = process\.env\.WEBHOOK_SECRET[\s\S]*?(?= {2}it\("GET \/health)/, ""],
    // convex-test before 0.0.59 gives no request id, and a newer one asks for a newer Convex.
    [/ {2}it\("GET \/health answers 200 with a request id"/, '  it("GET /health answers 200"'],
    [/(?<=toEqual\(\{ status: "ok" \}\);\n) {4}expect\(response\.headers\.get\("X-Request-ID"\)\)\.toBeTruthy\(\);\n/, ""],
    [/\n {2}it\("the webhook refuses a missing or wrong secret[\s\S]*?(?=\}\);\n$)/, ""],
  ]);
  // The example is a feature of the record and of the files written from it.
  edited(tree, "praxis.architecture.json", [[/"features": \[[^\]]*\]/, '"features": []']]);
  return tree;
}

const STAGE_TWO = /^convex\/_shared\/[^/]+\.(?:ts|json)$|^convex\/CHANGES\.md$|^convex\/convex\.config\.ts$/;

/** The project's files one imports. Convex's generated code and the schema are there. */
function imports(file: string, text: string): string[] {
  return [...text.matchAll(/\bfrom\s+"(\.[^"]+)"/g)]
    .map((match) => path.posix.join(path.posix.dirname(file), match[1]))
    .filter((target) => !target.startsWith("convex/_generated/") && target !== "convex/schema")
    .map((target) => (/\.\w+$/.test(target) ? target : `${target}.ts`));
}

export async function planConvex(root: string, config: PraxisConfig, state: ConvexState, templatesRoot?: string): Promise<ConvexPlan> {
  const tree = forAdoption(await composeServed(config, state, undefined, templatesRoot), state);
  const { files, later } = planFiles(root, tree, (file) => {
    if (file === "package.json" || file === "convex/schema.ts" || file.startsWith("convex/_generated/")) return null;
    return STAGE_TWO.test(file);
  }, (file, { contents }) => (file.endsWith(".ts") ? imports(file, contents.toString("utf8")) : []));
  const packages = new Set([...files].flatMap(([file, written]) => (file.endsWith(".ts") ? packageImports(written) : [])));
  return {
    tree, files, later, ...withPackages(root, tree, packages),
    schema: `${TABLES.exec(tree.get("convex/schema.ts")!.contents.toString("utf8"))![0].trim().replace(/^/, "  ")}\n  // @praxis:tables`,
    variables: VARIABLES,
  };
}
