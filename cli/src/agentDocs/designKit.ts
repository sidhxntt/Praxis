import { createPathMatcher } from "../lifecycle/tree";
import { bullets, code } from "./markdown";

/*
 * foundation.design: the design and agent kit every project with a frontend
 * gets (cli/templates/foundation.design). Its skills land in .claude/skills at
 * the repository root, its agent guides in docs/agents, and the design decisions
 * section in the frontend's DESIGN.md. Both agent-file renderers (the architecture
 * record's and the frontend-only one) point at it with the text below.
 */

export const DESIGN_KIT_MODULE = "foundation.design";
export const DESIGN_KIT_SKILLS = ".claude/skills";
export const DESIGN_KIT_GUIDES = "docs/agents";
/** A file every project with the kit has; the frontend-only renderer looks for it. */
export const DESIGN_KIT_PROBE = `${DESIGN_KIT_SKILLS}/web-design/SKILL.md`;

/** False for an adopted project that does without the kit: the exclude list of praxis.config.json covers it. */
export const hasDesignKit = (exclude: unknown): boolean => !createPathMatcher(Array.isArray(exclude) ? exclude.map(String) : [])(DESIGN_KIT_PROBE);

/** DESIGN.md's path from the repository root, for a frontend in `frontend` ("" at the root). */
export function designFile(frontend: string): string {
  return frontend ? `${frontend}/DESIGN.md` : "DESIGN.md";
}

/** The AGENTS.md section that points agents at the kit. */
export function designKitSection(frontend: string): string {
  const design = designFile(frontend);
  return [
    "## Design and agent workflow",
    `Praxis added a design and agent kit. Skills live in ${code(`${DESIGN_KIT_SKILLS}/`)}, where Claude Code loads them; other agents can read the same SKILL.md files.`,
    bullets([
      `UI work (pages, sections, components, redesigns): follow ${code(`${DESIGN_KIT_SKILLS}/web-design`)}. It starts from ${code(design)}.`,
      `Adding a page: keep its title, description, the sitemap and llms.txt in step. The public pages are listed in ${code(frontend ? `${frontend}/site.json` : "site.json")}, where the project has it; leave private and utility pages out.`,
      `Design decisions go in ${code(design)}: the product, its look, the colour, type and motion tokens, and the decision log. Change it in the same change as the UI.`,
      `Brand identity (name, words, logo, colour, type): ${code(`${DESIGN_KIT_SKILLS}/brand`)}.`,
      `Motion craft and 3D: ${code("web-motion")} and ${code("threejs")}, also in ${code(`${DESIGN_KIT_SKILLS}/`)}.`,
      `Guides for working with agents (writing tasks, context, parallel work, security, payments and more): ${code(`${DESIGN_KIT_GUIDES}/README.md`)}.`,
    ]),
  ].join("\n\n");
}

/** The CLAUDE.md lines that point Claude Code at the kit. */
export function designKitClaudeLines(frontend: string): string {
  return `UI work uses the web-design skill (${DESIGN_KIT_SKILLS}/web-design) and brand work the brand skill. Design decisions go in ${designFile(frontend)}. The agent guides are indexed in ${DESIGN_KIT_GUIDES}/README.md.`;
}
