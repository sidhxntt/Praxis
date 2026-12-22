import { errorDocument } from "../cli/output";
import { ArchitectureInputError } from "../foundation";
import { ExplainPathError } from "./explain";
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
