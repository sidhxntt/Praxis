import { errorDocument } from "../cli/output";
import { ArchitectureInputError } from "../foundation";
import { ExplainPathError } from "./explain";
import { AddUsageError } from "./modules";
import { ProjectNotFoundError } from "./project";
import { NoArchitectureRecordError } from "./sync";

/**
 * The error document of sync, explain and status (CLI --json and the MCP
 * tools print the same one), with codes an agent can branch on:
 * project_not_found, no_architecture_record, invalid_architecture_record and
 * usage; anything else keeps the general codes of errorDocument.
 */
export function foundationErrorDocument(error: unknown): Record<string, unknown> {
  const message = error instanceof Error ? error.message : String(error);
  const document = (code: string) => ({ ok: false, error: { code, message } });
  if (error instanceof ProjectNotFoundError) return document("project_not_found");
  if (error instanceof NoArchitectureRecordError) return document("no_architecture_record");
  if (error instanceof ArchitectureInputError) return document("invalid_architecture_record");
  if (error instanceof ExplainPathError || (error instanceof Error && error.name === "LifecycleUsageError")) return document("usage");
  return errorDocument(error);
}

/**
 * The error document of add, doctor, diff and upgrade (CLI --json and the MCP
 * tools add_module, doctor, doctor_fix, diff and upgrade return the same one),
 * with codes an agent can branch on: project_not_found, usage (an unknown
 * module, one add cannot apply here, a wrong flag), project_newer (upgrade
 * with an older Praxis), add_conflict (with the problems; nothing was
 * written), install_failed (the module was added; the install failed) and
 * destination_exists; anything else keeps the general codes of errorDocument.
 */
export function lifecycleErrorDocument(error: unknown): Record<string, unknown> {
  const message = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : "";
  const document = (code: string, extra: Record<string, unknown> = {}) => ({ ok: false, error: { code, message, ...extra } });
  if (error instanceof ProjectNotFoundError) return document("project_not_found");
  if (error instanceof AddUsageError || name === "LifecycleUsageError") return document("usage");
  if (name === "UpgradeUsageError") return document((error as { code?: string }).code ?? "usage");
  if (name === "UpgradeDestinationError") return document("destination_exists");
  if (name === "AddConflictError") {
    const conflict = error as unknown as { module: string; problems: string[] };
    return document("add_conflict", { module: conflict.module, problems: conflict.problems });
  }
  if (name === "AddInstallError") {
    return { ...document("install_failed"), result: (error as unknown as { result: unknown }).result };
  }
  return errorDocument(error);
}
