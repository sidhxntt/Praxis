import { z } from "zod";
import type { FeatureStep } from "../cli/feature";
import type { PraxisConfig, PraxisConfigV4 } from "../config/schema";
import type { Tree, TreeFile } from "../lifecycle/tree";
import type { Finding } from "../verify/types";
import type { LogicReport } from "./logic";
import type { Project } from "./repository";

/*
 * What praxiflow adopt needs to know about a stack. The command, its four
 * stages, Git, the state file, the comparison and the output are shared and
 * know no stack (adopt.ts, detect.ts, stages.ts, handover.ts); everything one
 * stack does differently is behind this interface, in stacks/<id>/. The rules
 * every stack keeps, and how to add one, are in
 * docs/superpowers/specs/2026-12-30-adopt-stacks.md.
 */

export const ADOPTION_FILE = "praxis.adoption.json";
/** What the old code does, as stage 1 recorded it. Its contents are the stack's. */
export const ANSWERS_FILE = "praxis.adoption.answers.json";

export const STAGES = {
  behaviour: "Stage 1, Record behaviour",
  foundation: "Stage 2, Add what is missing",
  move: "Stage 3, Move the code",
  handover: "Stage 4, Hand over",
} as const;
export type StageId = keyof typeof STAGES;

export const finding = (rule: string, message: string, fix: string, file: string | null = null, line: number | null = null): Finding => ({ file, line, rule: `adopt/${rule}`, message, fix });

/* ---------------------------------------------------------- what is there */

export interface Blocker {
  /** A stable identifier, such as express-version. */
  code: string;
  file?: string;
  line?: number;
  message: string;
  fix: string;
}

/** What a stack read from the repository. The rest of it is the stack's own, and described by StackEntry.detected. */
export interface Detected {
  name: string;
  /** The project's folder in its repository, such as server or apps/api; null at the repository's root. */
  folder: string | null;
}

export interface Detection<D extends Detected = Detected> {
  blockers: Blocker[];
  /** Null when the stack itself is refused. */
  detected: D | null;
  notes: string[];
}

/* ----------------------------------------------------- praxis.adoption.json */

export const acceptedSchema = z.strictObject({
  /** "GET /v1/groups/:groupId", several of them, or "*" for every route. */
  route: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  what: z.array(z.string().min(1)).min(1),
  reason: z.string().trim().min(1),
});
export type Accepted = z.infer<typeof acceptedSchema>;

/** The fields every adoption has. A stack's schema has all of them, and its own beside them. */
export const COMMON_STATE = {
  $comment: z.string(),
  praxisVersion: z.string(),
  startCommit: z.string(),
  stage: z.enum(Object.keys(STAGES) as [StageId, ...StageId[]]),
  /** praxis.config.json as it will be. It says which stack the adoption is for (StackEntry.adopts). */
  config: z.record(z.string(), z.unknown()),
  /** The project's folder in its repository, when it is not the root: see praxis.architecture.json. */
  folder: z.string().min(1).optional(),
  /** Foundation files the project does without or keeps as its own; becomes exclude in praxis.config.json. */
  exclude: z.array(z.string().min(1)),
  /** Names of tests of the project that cannot run here, or of files of them; the decision record lists them. */
  testsLeftOut: z.array(z.string().min(1)).optional(),
  /** Changes to the answers that the person wants. Each ends up in the decision record. */
  accepted: z.array(acceptedSchema).optional(),
  /** The hash of praxis.adoption.answers.json. */
  answers: z.string().optional(),
  /** The behaviour tests as they passed on the old code, by file. */
  behaviour: z.record(z.string(), z.string()).optional(),
  /** What stage 2 wrote. */
  foundation: z.array(z.string()).optional(),
};
export const commonState = z.object(COMMON_STATE);
export type AdoptionState = z.infer<typeof commonState>;

/* ------------------------------------------------- what Praxis would add */

/** A file a stage adds, or the reason it is left for a later one. */
export interface LaterFile {
  path: string;
  stage: 3 | 4;
  reason: string;
}

export interface FoundationPlan {
  /** Everything a new project with this configuration has. */
  tree: Tree;
  /** The files stage 2 writes. None of them exists. */
  files: Map<string, TreeFile>;
  later: LaterFile[];
  /** The project's package list with the missing packages added; empty when none is missing. The only files of the project adopt changes. */
  edits: Map<string, TreeFile>;
  /** "pino@10.4.0": what was added to it. */
  dependencies: string[];
  /** Packages the project has in another major version than the files are written for: "zod ^3.23.0 (written for 4.6.7)". */
  versions: string[];
}

/* -------------------------------------------------------- running a stage */

export interface Coverage {
  method: string;
  path: string;
  /** The status codes the behaviour tests saw. */
  statuses: number[];
}

/** What AdoptStack.run works with. */
export interface StageJob<S extends AdoptionState = AdoptionState, D extends Detected = Detected, P extends FoundationPlan = FoundationPlan> {
  root: string;
  state: S;
  detected: D;
  plan: P;
  /** The behaviour tests: test/behaviour/<topic>.behaviour.mjs. */
  tests: readonly string[];
  /** After stage 1: the text of praxis.adoption.answers.json, whose hash was checked. */
  recorded?: string;
  /** Told what is happening, one line at a time; a check takes minutes. */
  progress: (text: string) => void;
}

export interface StageRun<S extends AdoptionState = AdoptionState> {
  findings: Finding[];
  coverage: Coverage[];
  /** Stage 1, when it passed: what the old code does, and what the state keeps of it. Names and types, never a value: both are committed. */
  recorded?: { text: string; state: Partial<S> };
}

/** A script that ran a built file when the adoption started, and does not run it the same way now. */
export interface ChangedCommand {
  name: string;
  before: string;
  /** Null when the script is gone. */
  after: string | null;
}

/** What the steps of stage 4 name. */
export interface HandoverPlace<D = Detected> {
  reference: string;
  detected: D;
  foundation: Tree;
}

/** The sentences of the decision record that are the stack's. */
export interface Decision {
  /** "This API was not generated by Praxis. It was moved ... in place"; the start commit follows. */
  context: string;
  decisions: string[];
  /** What adopt recorded of the old code and compared: "the fields, types and headers of the old code's answers". */
  compared: string;
  /** What a new project has and this one lacked, so it still does not have it. */
  kept: { text: string; items: string[] };
}

/* ---------------------------------------------------------------- a stack */

/** The configuration as it is in a file: nothing in it was checked yet. */
export interface ConfigLike {
  shape?: unknown;
  backend?: { architecture?: unknown; stack?: unknown; platform?: unknown } | null;
}

export type Schema = Record<string, unknown>;

/** For StackEntry.detected: the parts the output schemas are made of. */
export interface SchemaKit {
  /** A strict object: all of these properties, but for the optional ones, and no others. */
  object(properties: Record<string, Schema>, optional?: string[]): Schema;
  text: Schema;
  nullable: Schema;
  strings: Schema;
  /** The schema of server.ts's ServerDetected, with these names under versions and these properties beside its own. */
  server(versions: readonly string[], more?: Record<string, Schema>): Schema;
}

/**
 * The light part of a stack, in stacks/<id>/entry.ts: what the help, the
 * output schema and the text output say. Every praxiflow command loads it, so
 * it imports types only; `load` imports the rest.
 */
export interface StackEntry<D extends Detected = Detected> {
  id: string;
  /** As in "an existing Express backend". Two parts of one framework have the same. */
  name: string;
  /** Who is asked first when a repository could be several: the lowest. Leave room: 10, 20, 30. */
  priority: number;
  /** praxiflow adopt --help, what a repository needs: "TypeScript with ES modules, Express 5, ...". */
  needs: string;
  /** The MCP tool's description: "Express with Prisma on PostgreSQL". */
  summary: string;
  /** This configuration is one of this stack's adoptions. No two entries say yes to the same one. */
  adopts(config: ConfigLike): boolean;
  /** The JSON Schema of what the stack detects. All but Express have a required "stack", { const: <id> }, so that exactly one matches. */
  detected(kit: SchemaKit): Schema;
  /** The first two lines of the text output: the versions, and what was found. */
  describe(detected: D): [string, string];
  /** The file missing packages are added to: package.json. */
  manifest(detected: D): string;
  load(): Promise<AdoptStack>;
}

/**
 * One stack praxiflow adopt can bring onto the architecture. `root` is the
 * project's folder; nothing here writes in it. A stack imports nothing from
 * adopt.ts, detect.ts, stages.ts, handover.ts or registry.ts, which call it.
 */
export interface AdoptStack<D extends Detected = Detected, S extends AdoptionState = AdoptionState, P extends FoundationPlan = FoundationPlan> {
  /* ------------------------------------------------------------ reading it */

  /**
   * The project itself is an application of this stack, whatever else is wrong
   * with it. `asked`: a person named the stack, with --config or by starting its
   * adoption, so what is a person's decision counts as decided.
   */
  claims(project: Project, asked?: boolean): boolean;
  /** For a repository no stack claims by itself: what this one can do with it when asked, as a note. */
  offer?(project: Project): string | undefined;
  /** Folders below it that hold one, for a command run at a repository's root. */
  folders(project: Project): string[];
  /** What is there, and why it cannot be adopted as it is. Called when `claims` says yes. */
  detect(project: Project): Promise<Detection<D>>;
  /** Codes of blockers that this stage's own files cause, such as the table Praxis's migration adds. */
  caused(stage: StageId): readonly string[];

  /* ----------------------------------------------------- the configuration */

  /** The configuration to propose, as prepareConfig takes it. */
  propose(detected: D): Record<string, unknown>;
  /** Throws a UsageError when a file given with --config is not one this stack can be adopted with. */
  accept(config: PraxisConfigV4, file: string, detected: D): void;

  /* -------------------------------------------------- praxis.adoption.json */

  /** z.strictObject({ ...COMMON_STATE, its own fields }). */
  state: z.ZodType<S>;
  begin(detected: D, config: object, startCommit: string, praxisVersion: string): S;
  /** Throws a UsageError for what the schema cannot say, such as a database address among the test values. */
  checkState(state: S): void;

  /* ------------------------------------------------- what Praxis would add */

  /** From foundation.ts: composeServed, then planFiles. */
  plan(root: string, config: PraxisConfig, detected: D, state: S, templatesRoot?: string): Promise<P>;
  /** What the project does without from stage 3 on, as patterns. */
  exclude(detected: D, foundation: Tree): string[];

  /* ------------------------------------------------ the checks of a stage */

  /** The tool that could rewrite the behaviour tests and Praxis's files, by its rule in verify, and its ignore file. */
  formatter: { rule: string; ignore: string } | null;
  /** What reading the project shows before anything runs, stage by stage. */
  inspect(root: string, state: S, plan: P): Promise<Finding[]>;
  /** Old migrations that are not what they were (repository.ts, changedFiles). */
  frozen(root: string, state: S): Finding[];
  /**
   * Copies the project, starts what it needs, installs, builds, tests and
   * starts it, and runs the behaviour tests: twice in stage 1, to record what
   * the code does; later to compare with that. When it finds nothing, it calls
   * `then` with the copy while everything still runs, and returns the findings
   * that gives.
   */
  run(job: StageJob<S, D, P>, then: (copy: string) => Promise<Finding[]>): Promise<StageRun<S>>;
  /** Compares the functions of the start commit with those of now (functions.ts, compareFunctions). */
  compare(root: string, state: S, foundation: Tree): Promise<LogicReport>;
  /** Steps of praxiflow verify, by id, that a new project of this stack does not configure either, so their notes ask for nothing. */
  unconfigured?: readonly string[];
  /** Whether the generators can work on every module the project had, without writing. */
  anchors(copy: string): Promise<Finding[]>;
  /** Uses them on the copy, before praxiflow verify judges it again. `named`: what ran, for its findings. */
  generate(copy: string): Promise<{ named: string; findings: Finding[] }>;

  /* -------------------------------------------------------- the hand-over */

  /** The folder with what Praxis writes for a new project, for the agent to copy from. */
  reference: {
    /** The template's files, changed where the old code does something differently. */
    adjust(tree: Tree, state: S): Tree | Promise<Tree>;
    /** For a project in a folder: the CI files its repository's root needs. */
    repository(tree: Tree, folder: string, branch: string): Tree;
    /** Adds a generated module, as the example of how one is laid out. */
    example(folder: string): Promise<void>;
  };
  /** Start commands that are not what they were. */
  commands(root: string, state: S): Promise<ChangedCommand[]>;
  /** What the decision record says about this stack. */
  decision(state: S): Decision;

  /** What the project's agent does from the start of each stage; `finished` after the last. steps.ts has what is the same everywhere. */
  steps: {
    behaviour(state: S): FeatureStep[];
    foundation(state: S, plan: P, detected: D): FeatureStep[];
    move(state: S, reference: string, detected: D): FeatureStep[];
    handover(state: S, commands: readonly ChangedCommand[], place: HandoverPlace<D>, logic?: LogicReport): FeatureStep[];
    finished(undecided: LogicReport["functions"]): FeatureStep[];
  };
}
