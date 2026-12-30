import { z } from "zod";
import { UsageError } from "../../../cli/terminal";
import type { Finding } from "../../../verify/types";
import { ADOPTION_FILE, COMMON_STATE, finding } from "../../stack";
import type { ConvexDetected } from "./detect";

/* What praxis.adoption.json has for a Convex project beside the common fields. */

const nullableText = z.string().min(1).nullable();
const note = z.string().min(1).optional();
const functionPath = z.string().regex(/^[\w./-]+:[\w$]+$/, { message: "must be a function's path, such as messages:list" });

/** The order is the order in the file. */
export const convexState = z.strictObject({
  $comment: COMMON_STATE.$comment,
  praxisVersion: COMMON_STATE.praxisVersion,
  startCommit: COMMON_STATE.startCommit,
  stage: COMMON_STATE.stage,
  config: COMMON_STATE.config,
  /** Command lines; null when the project has none. */
  app: z.strictObject({ build: nullableText, test: nullableText }),
  environment: z.record(z.string().regex(/^[A-Za-z_]\w*$/), z.string()),
  folder: COMMON_STATE.folder,
  exclude: COMMON_STATE.exclude,
  /** The public functions, each a route of Convex's HTTP API for the behaviour tests. */
  functions: z.array(z.strictObject({ path: functionPath, source: z.string().optional(), note })),
  /** The routes of convex/http.ts. */
  routes: z.array(z.strictObject({ method: z.string().regex(/^[A-Z]+$/), path: z.string().startsWith("/"), source: z.string().optional(), note })),
  testsLeftOut: COMMON_STATE.testsLeftOut,
  accepted: COMMON_STATE.accepted,
  /** Functions, tables, routes and jobs that others added or changed meanwhile, and that came with a merge: "function orders:refund", "table orders". */
  merged: z.array(z.string().regex(/^(function|table|route|job) \S/, { message: 'must be such as "function orders:refund", "table orders", "route POST /hooks" or "job clean up"' })).optional(),
  answers: COMMON_STATE.answers,
  behaviour: COMMON_STATE.behaviour,
  /** What the old functions were made with, for praxis.architecture.json. */
  adopted: z.strictObject({ functions: z.record(z.string(), z.record(z.string(), z.string())) }).optional(),
  /** Public functions that take anything, because they declare no arguments: for the person to know. */
  unchecked: z.array(z.string()).optional(),
  /** The variables that were set then, and the scripts a host may run. */
  started: z.strictObject({ environment: z.array(z.string()), scripts: z.record(z.string(), z.string()) }).optional(),
  foundation: COMMON_STATE.foundation,
});
export type ConvexState = z.infer<typeof convexState>;

const COMMENT = `Complete "functions" and "routes", correct "app", list under "testsLeftOut" the tests that cannot run here, and give test values under "environment" (never a real secret: this file is committed). praxiflow adopt --next writes the rest.`;

export function beginConvex(detected: ConvexDetected, config: object, startCommit: string, praxisVersion: string): ConvexState {
  return {
    $comment: COMMENT,
    praxisVersion,
    startCommit,
    stage: "behaviour",
    config: { ...config },
    app: detected.app,
    environment: Object.fromEntries(detected.environment.map((name) => [name, ""])),
    ...(detected.folder ? { folder: detected.folder } : {}),
    exclude: [],
    functions: detected.functions.filter((item) => item.visibility === "public").map(({ path, source }) => ({ path, source })),
    routes: detected.routes.map(({ method, path, source }) => ({ method, path, source })),
    testsLeftOut: [],
    accepted: [],
    merged: [],
  };
}

/** The backend gets this variable: it is not one of Convex's own, or of a frontend's build. */
const isDeployed = (name: string): boolean => !/^(CONVEX_|NEXT_PUBLIC_|VITE_|PUBLIC_|NUXT_|EXPO_PUBLIC_)/.test(name);

/** The variables of the backend that have a test value. */
export const deployedValues = (state: Pick<ConvexState, "environment">): Array<[string, string]> => Object.entries(state.environment).filter(([name, value]) => value !== "" && isDeployed(name));

/** The test values must not lead to a real deployment. */
export function checkConvexState(state: ConvexState): void {
  for (const [name, value] of Object.entries(state.environment)) {
    if (/\.convex\.(cloud|site)\b/.test(value) || /^CONVEX_(DEPLOY_KEY|DEPLOYMENT|SELF_HOSTED_\w+)$/.test(name)) {
      throw new UsageError(`${ADOPTION_FILE}: "environment" must not name a Convex deployment (${name}). adopt runs the project on a local backend of its own.`);
    }
  }
}

/** Scripts a host may run: what starts, builds or deploys the project. The others are listed for the person. */
export const isHostScript = (name: string, command: string): boolean => /^(pre|post)?(start|build|deploy|release|serve)(:|$)/.test(name) || /\bconvex\s+deploy\b/.test(command);

type Scripts = Readonly<Record<string, string>>;

/** A command line with those of the scripts it runs: npm run a, yarn a, run-s a b. */
export function commandWithScripts(command: string, scripts: Scripts, seen: readonly string[] = []): string {
  if (!/\b(npm|pnpm|yarn|bun|run-[sp]|npm-run-all|concurrently)\b/.test(command)) return command;
  const named = [...new Set(command.match(/[\w:.-]+/g) ?? [])].flatMap((word) => [word, word.replace(/^npm:/, "")]).filter((word) => scripts[word] !== undefined && !seen.includes(word));
  return [command, ...named.map((name) => commandWithScripts(scripts[name], scripts, [...seen, ...named]))].join("\n");
}

/** The Convex CLI works on a deployment, and can find one in its arguments or in the caller's sign-in. */
export const deploymentCommand = (command: string, scripts: Scripts): string | undefined =>
  /\bconvex(?:@\S+)?\s+(?:deploy|dev|run|import|export|env|data|logs|codegen|function-spec|insights|deployment)\b/.exec(commandWithScripts(command, scripts))?.[0];

const INSTALLS = ["preinstall", "install", "postinstall", "preprepare", "prepare", "postprepare"];

/** Before a command of the project runs: none may reach a deployment. */
export function deploymentFindings({ app }: Pick<ConvexState, "app">, scripts: Scripts): Finding[] {
  const report = (what: string, command: string | null | undefined, fix: string, file: string) => {
    const found = command ? deploymentCommand(command, scripts) : undefined;
    return found ? [finding("deployment-command", `${what} runs "${found}", which works on a deployment. adopt runs the project on a local backend only, so nothing was run.`, fix, file)] : [];
  };
  return [
    ...(["build", "test"] as const).flatMap((name) => report(`"app.${name}", ${JSON.stringify(app[name])},`, app[name], `Set "app.${name}" to the part that needs no deployment, such as ${name === "build" ? '"npx next build"' : '"npx vitest run"'}, or to null when there is none. The script itself stays as it is.`, ADOPTION_FILE)),
    ...INSTALLS.flatMap((name) => report(`The script "${name}", which an install runs,`, scripts[name], "Take that out of the script first, as a change of its own, and commit the generated code instead.", "package.json")),
  ];
}

/** The project's own command, or the part of it that needs no deployment: "npx convex deploy --cmd 'npm run build:web'". */
export function localCommand(command: string | null, scripts: Scripts): string | null {
  if (command === null || !deploymentCommand(command, scripts)) return command;
  const inner = /\bconvex(?:@\S+)?\s+deploy\b[^\n]*?\s--cmd[=\s]+(?:"([^"]+)"|'([^']+)')/.exec(commandWithScripts(command, scripts));
  const part = inner?.[1] ?? inner?.[2];
  return part && !deploymentCommand(part, scripts) ? part : null;
}

export const startedWith = (state: Pick<ConvexState, "environment">, scripts: Readonly<Record<string, string>>): NonNullable<ConvexState["started"]> => ({
  environment: Object.entries(state.environment).filter(([, value]) => value !== "").map(([name]) => name).sort(),
  scripts: Object.fromEntries(Object.entries(scripts).filter(([name, command]) => isHostScript(name, command))),
});

/** Later stages: the hosting that is there can still build, start and deploy the project. */
export function startFindings(state: ConvexState, scripts: Readonly<Record<string, string>>): Finding[] {
  if (!state.started) return [];
  const findings: Finding[] = [];
  for (const [name, before] of Object.entries(state.started.scripts)) {
    if (scripts[name] === before) continue;
    findings.push(finding("start-changed", `The script "${name}" ran ${JSON.stringify(before)} and ${scripts[name] === undefined ? "is gone" : `runs ${JSON.stringify(scripts[name])}`}. The present hosting may run it.`, "Put it back. A command Praxis needs goes in a script with another name.", "package.json"));
  }
  const fresh = startedWith(state, {}).environment.filter((name) => !state.started!.environment.includes(name));
  if (fresh.length) findings.push(finding("start-changed", `The backend now needs ${fresh.join(", ")}, which it did not need before. A deployment without ${fresh.length === 1 ? "it" : "them"} would refuse the code, or fail.`, 'Declare what is new as v.optional(...) in convex/convex.config.ts, and take the test value out of "environment".', ADOPTION_FILE));
  return findings;
}
