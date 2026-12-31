/**
 * What the dashboard's server and its page (cli/gallery-app, a build of its
 * own) say to each other. No import: the page is type-checked with these and
 * without the rest of the CLI.
 */

export const VIEW_DATA_VERSION = 2;

export interface ViewFinding {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  file: string | null;
  line: number | null;
  rule: string | null;
  fix: string | null;
  /** The layer the file is in, for architecture findings. */
  layer: string | null;
}

export interface ViewLayer {
  id: string;
  description: string;
  paths: string[];
  /** Other layers it may import (its own files always); "*" for any. */
  mayImport: string[];
  generators: string[];
}

export interface ViewEdge {
  from: string;
  to: string;
  /** "<layer>:public": only another feature's public files. */
  publicOnly: boolean;
}

export interface ViewRoute {
  method: string;
  path: string;
  operationId: string | null;
  summary: string | null;
  /** The feature that serves it, when one does. */
  feature?: string | null;
}

/** One file that differs from the foundation: line counts only, never its contents. */
export interface ViewChange {
  path: string;
  status: "added" | "modified" | "deleted";
  additions: number;
  deletions: number;
  binary: boolean;
  secret: boolean;
}

export interface ViewCommit {
  hash: string;
  at: string;
  author: string;
  subject: string;
  files: number;
  features: string[];
  layers: string[];
}

export interface ViewEnvGroup {
  /** The module that declares the variables, as praxiflow add names it (capability.sentry, auth.jwt, server.express). */
  module: string;
  /** The .env.example that lists them, project-relative. */
  file: string;
  variables: Array<{ name: string; inEnv: boolean }>;
}

export interface ViewData {
  schemaVersion: typeof VIEW_DATA_VERSION;
  project: { name: string; root: string; writtenBy: string | null; runningVersion: string };
  /** server, serverless, or frontend for a project without a backend. */
  kind: "server" | "serverless" | "frontend";
  /** Display name of the backend ("TypeScript + Express"), or "Frontend only". */
  stack: string;
  backend: string | null;
  frontend: string | null;
  /** The choices in praxis.config.json, for people. */
  facts: Array<{ label: string; value: string }>;
  /** The one command to run next, as status says, or doctor --architecture when only the layer rules are broken. */
  next: { command: string; reason: string };
  features: ViewFeature[];
  architecture: {
    /** True when the project has praxis.architecture.json; without it the rest is empty. */
    record: boolean;
    /** Folder of the backend ("" for the root): every layer path is relative to it. */
    root: string;
    layers: ViewLayer[];
    edges: ViewEdge[];
    /** The layer that holds feature modules and the folder they live in. */
    modules: { layer: string; root: string; features: string[] } | null;
    /** doctor --architecture's errors and warnings, with file, line, rule and fix. */
    violations: ViewFinding[];
    /** Said when part of the panel does not apply. */
    note: string | null;
  };
  health: {
    ok: boolean;
    errors: number;
    warnings: number;
    fingerprints: "valid" | "missing" | "invalid";
    files: {
      /** Files the fingerprints record. */
      tracked: number;
      /** Tracked files still exactly as Praxis wrote them. */
      untouched: number;
      edited: string[];
      /** Files today's templates write differently (praxiflow upgrade). */
      upgraded: string[];
    };
    /** doctor's errors and warnings that are not architecture findings. */
    problems: ViewFinding[];
    /** doctor's notes, without the ones the file lists already show. */
    notes: ViewFinding[];
    /** What doctor --fix would change. */
    fixes: Array<{ file: string; detail: string }>;
    /** What verify runs here, or why it does not. */
    verify: { available: boolean; note: string | null };
  };
  api: {
    /** The OpenAPI contract, project-relative, or null. */
    contract: string | null;
    /** Why there are no routes, when there are none to list. */
    note: string | null;
    groups: Array<{ name: string; routes: ViewRoute[] }>;
    /** Serverless: what clients and the platform call. */
    functions: ViewFunction[];
    /** Serverless: the tables the schema or the migrations define. */
    tables: string[];
    capabilities: string[];
    env: ViewEnvGroup[];
    /** .env files found next to the .env.example files, project-relative. */
    envFiles: string[];
  };
  /** diff --stat: what the project changed, added and removed since generation; null with a note when it could not run. */
  changes: { entries: ViewChange[]; lockfiles: string[]; excluded: string[]; note: string | null };
  /** As praxiflow sync sees them. */
  agentFiles: { available: boolean; stale: string[]; edited: string[] };
  /** What praxiflow add accepts here. */
  addable: { modules: string[]; capabilities: string[]; generators: string[] };
  /** The versions, and what upgrade --dry-run would do. */
  upgrade: {
    available: boolean;
    from: string | null;
    to: string;
    command: string | null;
    message: string;
    applied: Array<{ path: string; reason: string }>;
    manual: Array<{ path: string; message: string }>;
    notes: string[];
  };
  activity: {
    /** False without Git, without a repository or before the first commit; note says which. */
    available: boolean;
    note: string | null;
    branch: string | null;
    uncommitted: string[];
    truncated: boolean;
    days: number;
    commits: ViewCommit[];
  };
}

export interface ViewFeature {
  name: string;
  /** Project-relative folder. */
  path: string;
  files: number;
  tests: number;
  /** Files of the feature that diff names: changed, added or removed since generation. */
  changed: number;
  routes: Array<{ method: string; path: string }>;
  /** Names of its functions, on a serverless project. */
  functions: string[];
  findings: number;
  /** Commits that touched it in the period the activity covers. */
  commits: number;
  lastChange: { at: string; subject: string } | null;
}

export interface ViewFunction {
  name: string;
  /** query, mutation, action, HTTP route, scheduled job or Edge Function. */
  kind: string;
  /** Who may call it, where the code or its settings say so. */
  access: string | null;
  feature: string | null;
  file: string | null;
  line: number | null;
}

/** The counts of one look at the project. */
export interface HistorySnapshot {
  /** ISO 8601. */
  at: string;
  errors: number;
  warnings: number;
  /** doctor --architecture's errors and warnings. */
  findings: number;
  /** doctor's other errors and warnings. */
  problems: number;
  /** Files changed since Praxis wrote them, or null without valid fingerprints. */
  edited: number | null;
  missingEnv: number;
  features: number;
  /** Routes of the contract, or functions of a serverless project. */
  operations: number;
}

export interface HistoryRun {
  at: string;
  source: "view" | "cli" | "mcp";
  fast: boolean;
  ok: boolean;
  durationMs: number;
  steps: Array<{ id: string; title: string; phase: string; ok: boolean; durationMs: number; findings: number }>;
  skipped: number;
}

export interface ProjectHistory {
  snapshots: HistorySnapshot[];
  runs: HistoryRun[];
}

/** What GET /api/history returns. */
export interface ViewHistory extends ProjectHistory {
  /** False when nothing is kept (PRAXIS_HISTORY=off, or CI). */
  enabled: boolean;
}

export interface KnownProject {
  id: string;
  root: string;
  name: string;
  stack: string | null;
  /** The last time view or verify ran in it. */
  lastSeen: string;
  snapshot: HistorySnapshot | null;
  run: HistoryRun | null;
}

/** What GET /api/projects returns. */
export interface ViewProjects {
  enabled: boolean;
  /** The project view was started in. */
  current: string;
  projects: KnownProject[];
}
