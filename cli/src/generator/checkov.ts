import { writeFile } from "node:fs/promises";
import path from "node:path";
import { isFullstackView } from "../config/legacy";
import { normalizeConfig } from "../config/normalize";
import { PraxisConfig } from "../config/schema";
import type { ServerStack } from "../config/v4";
import accepted from "./checkov-accepted.json";

/**
 * Where an accepted Checkov finding applies: every Pro project, or the files of
 * one module (Kubernetes manifests, or one cloud's Terraform).
 */
export type CheckovScope = "project" | "kubernetes" | "aws" | "azure" | "gcp";

export interface CheckovAcceptance {
  scope: CheckovScope;
  reason: string;
  /** The server stacks the entry applies to; every stack when left out. */
  stacks?: ServerStack[];
}

export interface CheckovInlineAcceptance extends CheckovAcceptance {
  /** The resources (last part of Checkov's resource id) that carry the suppression. */
  resources: string[];
}

export interface CheckovAccepted {
  /** Checks skipped project-wide (skip-check in .checkov.yaml). */
  checks: Record<string, CheckovAcceptance>;
  /** Paths skipped project-wide (skip-path in .checkov.yaml). */
  paths: Record<string, CheckovAcceptance>;
  /** Checks suppressed on the named resources in the templates themselves. */
  inline: Record<string, CheckovInlineAcceptance>;
}

/**
 * The Checkov findings Praxis accepts, with reasons. The same file is the
 * runtime harness's CHECKOV_ACCEPTED (cli/scripts/runtime/infra.mjs), so the
 * generated configuration and Praxis's own infrastructure check cannot drift.
 */
export const CHECKOV_ACCEPTED: CheckovAccepted = accepted as CheckovAccepted;

export const CHECKOV_CONFIG_FILE = ".checkov.yaml";

const SCOPE_TITLES: Record<CheckovScope, string> = {
  project: "Every Pro project",
  kubernetes: "Kubernetes manifests (k8s/)",
  aws: "Terraform for AWS (infra/terraform/)",
  azure: "Terraform for Azure (infra/terraform/)",
  gcp: "Terraform for Google Cloud (infra/terraform/)",
};

/**
 * The scopes whose files this configuration generates, in a fixed order:
 * every server project (Express, Django, Gin), then its Kubernetes and its
 * Terraform cloud. Frontend-only and serverless projects have none.
 */
export function checkovScopes(config: PraxisConfig): CheckovScope[] {
  if (config.projectType === "pro-backend") {
    const capabilities = config.pro.resolvedCapabilities;
    const scopes: CheckovScope[] = ["project"];
    if (capabilities.includes("kubernetes")) scopes.push("kubernetes");
    if (capabilities.includes("terraform") && config.pro.cloud) scopes.push(config.pro.cloud);
    return scopes;
  }
  if (!config.backend) return [];
  const backend = normalizeConfig(config).config.backend;
  if (backend?.architecture !== "server") return [];
  const scopes: CheckovScope[] = ["project"];
  if (backend.capabilities.resolved.includes("kubernetes")) scopes.push("kubernetes");
  if (backend.infrastructure.terraform !== null) scopes.push(backend.infrastructure.terraform);
  return scopes;
}

function stackOf(config: PraxisConfig): ServerStack {
  if (config.projectType !== "pro-backend") return "express";
  return config.pro.stack === "python-django" ? "django" : "gin";
}

/**
 * The project's .checkov.yaml: the accepted checks and paths for the modules it
 * has, each under a comment with its reason. Undefined for projects without a
 * server backend. Paths are relative to the folder the backend's CI scans: a
 * full-stack Express workspace scans backend/, which holds no docker-compose.yml.
 */
export function renderCheckovConfig(config: PraxisConfig): string | undefined {
  const scopes = checkovScopes(config);
  if (scopes.length === 0) return undefined;
  const stack = stackOf(config);
  const workspace = isFullstackView(config);
  const applies = (entry: CheckovAcceptance, id?: string) =>
    (!entry.stacks || entry.stacks.includes(stack)) && !(workspace && id === "docker-compose.yml");
  const titles: Record<CheckovScope, string> = {
    ...SCOPE_TITLES,
    ...(stack === "express" ? { project: "Every Express project" } : {}),
  };
  const lines = [
    "# Checkov settings, written by Praxis. CI runs bridgecrewio/checkov-action with this file",
    "# (config_file: .checkov.yaml), and the step fails on any finding that is not accepted here.",
    "#",
    "# Each entry is a finding Praxis accepts in the files it generated for this project's modules,",
    "# with the reason above it. Findings accepted for one resource only are suppressed on that",
    "# resource instead (checkov.io/skip annotations in k8s/, #checkov:skip comments in",
    "# infra/terraform/). Remove an entry once you fix the finding; add one only with a reason.",
    "",
  ];
  const section = (key: string, entries: Record<string, CheckovAcceptance>, quote: boolean) => {
    const applicable = Object.entries(entries).some(([id, entry]) => scopes.includes(entry.scope) && applies(entry, id));
    if (!applicable) return;
    lines.push(...(key === "skip-check" ? [] : [""]), `${key}:`);
    for (const scope of scopes) {
      const selected = Object.entries(entries).filter(([id, entry]) => entry.scope === scope && applies(entry, id));
      if (selected.length === 0) continue;
      lines.push(`  # --- ${titles[scope]}`);
      for (const [id, entry] of selected) {
        lines.push(`  # ${entry.reason}`);
        lines.push(`  - ${quote ? JSON.stringify(id) : id}`);
      }
    }
  };
  section("skip-check", CHECKOV_ACCEPTED.checks, false);
  section("skip-path", CHECKOV_ACCEPTED.paths, true);
  return `${lines.join("\n")}\n`;
}

/**
 * Writes .checkov.yaml where the backend's CI reads it: the backend folder,
 * which is the project root, or backend/ beside a frontend (Express, Django
 * and Gin alike). Does nothing for other projects.
 */
export async function writeCheckovConfig(directory: string, config: PraxisConfig): Promise<void> {
  const text = renderCheckovConfig(config);
  if (text === undefined) return;
  const backend = isFullstackView(config) ? path.join(directory, "backend") : directory;
  await writeFile(path.join(backend, CHECKOV_CONFIG_FILE), text);
}
