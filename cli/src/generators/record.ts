import { enforcementFiles, mergeTomlSection, readTomlSection } from "../foundation/enforcement";
import { ARCHITECTURE_RECORD_FILE, serializeArchitectureRecord } from "../foundation/record";
import { renderAgentsMd, renderArchitectureMd, renderClaudeMd, renderFolderNotes } from "../foundation/render";
import { ArchitectureRecord } from "../foundation/types";
import { ChangeSet } from "./changes";
import { GeneratorProject } from "./project";

/**
 * After a resource: the record's `features` gains the new module, and the
 * agent files written from the record (AGENTS.md, ARCHITECTURE.md, CLAUDE.md,
 * the folder notes) are rendered again with the foundation's own renderers.
 * A file is rewritten only while it is exactly what the renderers made of the
 * old record; a file someone edited is left alone, with a note (praxiflow sync
 * --force is the command that rewrites edited agent files on purpose).
 */
export async function recordFeature(changes: ChangeSet, project: GeneratorProject, feature: string, notes: string[]): Promise<void> {
  const before = project.record;
  const exclude = new Set(before.moduleRules.exclude);
  const features = [...new Set([...before.features, ...project.features.filter((name) => !exclude.has(name)), feature])].sort();
  const after: ArchitectureRecord = { ...before, features };
  const recordText = await changes.read(ARCHITECTURE_RECORD_FILE);
  if (recordText !== undefined) await changes.update(ARCHITECTURE_RECORD_FILE, serializeArchitectureRecord(after));

  const options = { projectName: project.name, designKit: project.designKit };
  const render = (record: ArchitectureRecord): Record<string, string> => ({
    "AGENTS.md": renderAgentsMd(record, options),
    "ARCHITECTURE.md": renderArchitectureMd(record, options),
    "CLAUDE.md": renderClaudeMd(record, options),
    ...renderFolderNotes(record),
  });
  const old = render(before);
  const next = render(after);
  const skipped: string[] = [];
  for (const file of Object.keys(next).sort()) {
    if (old[file] === next[file]) continue;
    const current = await changes.read(file);
    if (current === undefined) continue;
    if (current === old[file]) await changes.update(file, next[file]);
    else skipped.push(file);
  }
  // Django's import-linter contracts (a section of pyproject.toml) gain the feature's public-entry
  // contract, under the same rule: only while the section is what the old record gave.
  const oldSections = new Map(enforcementFiles(before).filter((item) => item.kind === "toml-section").map((item) => [item.path, item]));
  for (const item of enforcementFiles(after)) {
    const previous = oldSections.get(item.path);
    if (item.kind !== "toml-section" || !previous || previous.contents === item.contents) continue;
    const current = await changes.read(item.path);
    if (current === undefined) continue;
    if (readTomlSection(current, item.section!) === previous.contents) await changes.update(item.path, mergeTomlSection(current, item.section!, item.contents));
    else skipped.push(`${item.path} [${item.section}]`);
  }
  if (skipped.length) {
    notes.push(
      `${skipped.join(", ")} ${skipped.length === 1 ? "was" : "were"} edited by hand, so ${skipped.length === 1 ? "it was" : "they were"} left as ${skipped.length === 1 ? "it is" : "they are"}; ` +
        `${ARCHITECTURE_RECORD_FILE} now lists ${feature}. Run npx praxiflow@${before.praxisVersion} sync --force to render ${skipped.length === 1 ? "it" : "them"} again, or add the feature by hand.`,
    );
  }
}
