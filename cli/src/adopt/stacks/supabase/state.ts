import { z } from "zod";
import { UsageError } from "../../../cli/terminal";
import { AnswerRecord, parseAnswers } from "../../answers";
import { ADOPTION_FILE, COMMON_STATE } from "../../stack";
import type { DatabaseRecord } from "./database";
import type { SupabaseDetected } from "./detect";
import { PLATFORM_ENVIRONMENT } from "./detect";

/* praxis.adoption.json and praxis.adoption.answers.json of a Supabase project. */

const variable = z.string().regex(/^[A-Za-z_]\w*$/);

/** The order is the order in the file. */
export const supabaseState = z.strictObject({
  $comment: COMMON_STATE.$comment,
  praxisVersion: COMMON_STATE.praxisVersion,
  startCommit: COMMON_STATE.startCommit,
  stage: COMMON_STATE.stage,
  config: COMMON_STATE.config,
  tests: z.strictObject({
    /** The command that runs the functions' own tests; null when there are none. */
    functions: z.string().min(1).nullable(),
    /** The pgTAP suites, or folders of them, that supabase test db runs. */
    database: z.array(z.string().regex(/^supabase\/(?!.*\.\.)/)),
  }),
  environment: z.record(variable, z.string()),
  /** Becomes "adopted" in praxis.architecture.json: what the project had on the first day. */
  adopted: z.strictObject({
    lastMigration: z.string().min(1),
    functions: z.record(z.string(), z.strictObject({ verifyJwt: z.boolean() })),
  }),
  folder: COMMON_STATE.folder,
  exclude: COMMON_STATE.exclude,
  routes: z.array(z.strictObject({ method: z.string().regex(/^[A-Z]+$/), path: z.string().startsWith("/"), source: z.string().optional(), note: z.string().min(1).optional() })),
  testsLeftOut: COMMON_STATE.testsLeftOut,
  accepted: COMMON_STATE.accepted,
  answers: COMMON_STATE.answers,
  /** The version of the Supabase CLI stage 1 ran: another one brings other versions of the platform, whose answers differ. */
  cli: z.string().optional(),
  behaviour: COMMON_STATE.behaviour,
  /** The variables that had a value then: the present hosting sets no others. */
  started: z.strictObject({ environment: z.array(z.string()) }).optional(),
  /** Access rules stage 1 found that a person should look at. They stay as they are. */
  unsafe: z.array(z.string()).optional(),
  foundation: COMMON_STATE.foundation,
});
export type SupabaseState = z.infer<typeof supabaseState>;

const COMMENT = `Complete "routes", check "tests", and give test values under "environment" (never a real secret: this file is committed). praxiflow adopt --next writes the rest. Leave "adopted" as it is, unless a finding says what to write there.`;

export const functionRoute = (name: string): string => `/functions/v1/${name}`;

export function newState(detected: SupabaseDetected, config: object, startCommit: string, praxisVersion: string): SupabaseState {
  return {
    $comment: COMMENT,
    praxisVersion,
    startCommit,
    stage: "behaviour",
    config: { ...config },
    tests: { functions: detected.tests.functions, database: detected.tests.database ? ["supabase/tests"] : [] },
    environment: Object.fromEntries(detected.environment.map((name) => [name, ""])),
    adopted: {
      lastMigration: detected.migrations[detected.migrations.length - 1] ?? "none",
      functions: Object.fromEntries(detected.functions.map(({ name, verifyJwt }) => [name, { verifyJwt }])),
    },
    ...(detected.folder ? { folder: detected.folder } : {}),
    exclude: [],
    testsLeftOut: [],
    accepted: [],
    // A function decides itself which methods and paths below its own it answers, so the agent splits these.
    routes: detected.functions.map(({ name, entry }) => ({ method: "ALL", path: functionRoute(name), source: `${entry}:1` })),
  };
}

/** The test values must not lead to a real project or database, and the platform's own are set for the functions. */
export function checkState(state: SupabaseState): void {
  for (const [name, value] of Object.entries(state.environment)) {
    if (/\bpostgres(ql)?:\/\/|\bsupabase\.(?:co|com)\b/.test(value)) throw new UsageError(`${ADOPTION_FILE}: "environment" must not hold the address of a database or of a Supabase project (${name}). adopt starts a Supabase of its own.`);
    if (value && PLATFORM_ENVIRONMENT.test(name) && !name.startsWith("SUPABASE_AUTH_")) throw new UsageError(`${ADOPTION_FILE}: "environment" must not set ${name}: the platform gives it to every function, and adopt's own Supabase does too.`);
  }
}

export const setNames = ({ environment }: Pick<SupabaseState, "environment">): string[] => Object.entries(environment).filter(([, value]) => value !== "").map(([name]) => name).sort();

/* ------------------------------------------- praxis.adoption.answers.json */

export interface Recorded {
  answers: AnswerRecord;
  database: DatabaseRecord;
}

/** The answers in the form every stack has, and the database beside them. */
export const serializeRecorded = ({ answers, database }: Recorded): string => `${JSON.stringify({ ...answers, database }, null, 1)}\n`;

export function parseRecorded(text: string): Recorded {
  const { database, ...answers } = JSON.parse(text) as AnswerRecord & { database: DatabaseRecord };
  return { answers: parseAnswers(JSON.stringify(answers)), database };
}
