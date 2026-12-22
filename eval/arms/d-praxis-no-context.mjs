// Arm D: arm C without the agent foundation. The code is identical; what the
// agent is given is not. It separates "the architecture helps" from "the
// instructions and tools help".

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { adapter as praxisAdapter, setup as setupPraxis, VERSIONS } from "./c-praxis.mjs";

export const id = "d";
export const title = "Praxis without its agent context: no AGENTS.md, CLAUDE.md, MCP or verify";

/** The same probes as arm C: the code is identical, only the context differs. */
export const adapter = (options) => ({ ...praxisAdapter(options), name: `arm-d-praxis-${options?.praxisVersion ?? "2.0"}` });

/** What arm D takes away (spec 12.1). */
export const REMOVED_FILES = ["AGENTS.md", "CLAUDE.md", ".mcp.json"];
export const REMOVED_SCRIPTS = ["verify"];

export async function setup(context) {
  const result = await setupPraxis(context);
  const removed = [];
  for (const file of REMOVED_FILES) {
    const path = join(result.repo, file);
    if (existsSync(path)) {
      rmSync(path);
      removed.push(file);
    }
  }
  const manifest = join(result.repo, "package.json");
  if (existsSync(manifest)) {
    const parsed = JSON.parse(readFileSync(manifest, "utf8"));
    for (const script of REMOVED_SCRIPTS) {
      if (parsed.scripts?.[script] !== undefined) {
        delete parsed.scripts[script];
        removed.push(`package.json#scripts.${script}`);
      }
    }
    writeFileSync(manifest, `${JSON.stringify(parsed, null, 2)}\n`);
  }
  context.log?.(`removed ${removed.join(", ") || "nothing"}`);
  return {
    ...result,
    agent: { mcp: false, instructionFiles: [] },
    provenance: { ...result.provenance, arm: id, removed, shapes: Object.keys(VERSIONS) },
  };
}
