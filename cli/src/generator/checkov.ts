import { writeFile } from "node:fs/promises";
import path from "node:path";
import { PraxisConfig } from "../config/schema";
import accepted from "./checkov-accepted.json";

/**
 * Where an accepted Checkov finding applies: every Pro project, or the files of
 * one module (Kubernetes manifests, or one cloud's Terraform).
 */
export type CheckovScope = "project" | "kubernetes" | "aws" | "azure" | "gcp";

export interface CheckovAcceptance {
  scope: CheckovScope;
  reason: string;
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

/** The scopes whose files this configuration generates, in a fixed order. */
export function checkovScopes(config: PraxisConfig): CheckovScope[] {
  if (config.projectType !== "pro-backend") return [];
  const capabilities = config.pro.resolvedCapabilities;
  const scopes: CheckovScope[] = ["project"];
  if (capabilities.includes("kubernetes")) scopes.push("kubernetes");
  if (capabilities.includes("terraform") && config.pro.cloud) scopes.push(config.pro.cloud);
  return scopes;
}

/**
 * The project's .checkov.yaml: the accepted checks and paths for the modules it
 * has, each under a comment with its reason. Undefined outside Pro projects.
 */
export function renderCheckovConfig(config: PraxisConfig): string | undefined {
  const scopes = checkovScopes(config);
  if (scopes.length === 0) return undefined;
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
    const applicable = Object.values(entries).some((entry) => scopes.includes(entry.scope));
    if (!applicable) return;
    lines.push(...(key === "skip-check" ? [] : [""]), `${key}:`);
    for (const scope of scopes) {
      const selected = Object.entries(entries).filter(([, entry]) => entry.scope === scope);
      if (selected.length === 0) continue;
      lines.push(`  # --- ${SCOPE_TITLES[scope]}`);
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

/** Writes .checkov.yaml into a Pro project folder; does nothing for other projects. */
export async function writeCheckovConfig(directory: string, config: PraxisConfig): Promise<void> {
  const text = renderCheckovConfig(config);
  if (text !== undefined) await writeFile(path.join(directory, CHECKOV_CONFIG_FILE), text);
}
