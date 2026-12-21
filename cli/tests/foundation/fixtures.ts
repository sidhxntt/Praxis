import { ArchitectureInput, buildArchitectureRecord } from "../../src/foundation";
import { ArchitectureRecord, BackendKind } from "../../src/foundation/types";

export const VERSION = "2.0.0";

/** One representative input per stack and platform; snapshots are keyed by these. */
export const INPUTS: Readonly<Record<BackendKind, ArchitectureInput>> = {
  express: {
    stack: "express",
    capabilities: ["redis-cache", "background-jobs", "sentry"],
    features: ["users", "orders"],
    praxisVersion: VERSION,
    packageManager: "npm",
  },
  django: {
    stack: "django",
    capabilities: ["redis-cache", "background-jobs"],
    features: ["orders"],
    praxisVersion: VERSION,
    packageManager: "npm",
    root: "backend",
    frontend: "frontend",
  },
  gin: {
    stack: "gin",
    capabilities: [],
    features: [],
    praxisVersion: VERSION,
    packageManager: "pnpm",
  },
  convex: {
    platform: "convex",
    capabilities: ["scheduled-jobs"],
    features: ["tasks"],
    praxisVersion: VERSION,
    packageManager: "pnpm",
    frontend: "frontend",
  },
  supabase: {
    platform: "supabase",
    capabilities: ["scheduled-jobs", "object-storage"],
    features: ["profiles"],
    praxisVersion: VERSION,
    packageManager: "npm",
    frontend: "frontend",
  },
};

export const KINDS = Object.keys(INPUTS) as BackendKind[];

export function recordFor(kind: BackendKind): ArchitectureRecord {
  return buildArchitectureRecord(INPUTS[kind]);
}

export const DECISION = {
  date: "2026-12-21",
  reasons: [
    { choice: "Server architecture", reason: "The team runs containers and wants one API process it owns." },
    { choice: "Redis", reason: "Needed by background jobs." },
  ],
};
