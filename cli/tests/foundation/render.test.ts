import { describe, expect, it } from "vitest";
import {
  buildArchitectureRecord,
  changeDecisionFile,
  DECISION_TEMPLATE_FILE,
  FIRST_DECISION_FILE,
  renderAgentsMd,
  renderArchitectureMd,
  renderChangeDecisionRecord,
  renderClaudeMd,
  renderDecisionRecord,
  renderDecisionTemplate,
  renderFolderNotes,
  renderFoundationDocs,
  SERVERLESS_LAYOUT_STATEMENT,
  STACK_DESCRIPTORS,
} from "../../src/foundation";
import { moduleRuleLines } from "../../src/foundation/render";
import { DECISION, INPUTS, KINDS, recordFor } from "./fixtures";

const NAME = { projectName: "shop" };

describe.each(KINDS)("%s agent files", (kind) => {
  const record = recordFor(kind);

  it("AGENTS.md matches the snapshot", async () => {
    await expect(renderAgentsMd(record, NAME)).toMatchFileSnapshot(`__snapshots__/${kind}/AGENTS.md`);
  });

  it("ARCHITECTURE.md matches the snapshot", async () => {
    await expect(renderArchitectureMd(record, NAME)).toMatchFileSnapshot(`__snapshots__/${kind}/ARCHITECTURE.md`);
  });

  it("CLAUDE.md matches the snapshot", async () => {
    await expect(renderClaudeMd(record)).toMatchFileSnapshot(`__snapshots__/${kind}/CLAUDE.md`);
  });

  it("the decision record matches the snapshot", async () => {
    await expect(renderDecisionRecord(record, { ...NAME, ...DECISION })).toMatchFileSnapshot(`__snapshots__/${kind}/0001-architecture.md`);
  });

  it("every folder note matches its snapshot", async () => {
    const notes = renderFolderNotes(record);
    expect(Object.keys(notes)).toEqual(record.folderNotes.map((note) => (record.root ? `${record.root}/${note.path}` : note.path)));
    for (const [path, contents] of Object.entries(notes)) {
      await expect(contents).toMatchFileSnapshot(`__snapshots__/${kind}/notes/${path.replace(/\//g, "__")}`);
    }
  });

  it("AGENTS.md carries the facts an agent needs", () => {
    const agents = renderAgentsMd(record, NAME);
    expect(agents).toContain(record.commands.verify);
    for (const layer of record.layers) expect(agents).toContain(`\`${layer.id}\``);
    for (const file of Object.keys(record.anchors)) expect(agents).toContain(`\`${file}\``);
    for (const id of record.generators) expect(agents).toContain(`npx praxiflow@2.0.0 add ${id}`);
    expect(agents).toContain("explain <path>");
    expect(agents.endsWith("\n")).toBe(true);
    expect(agents).not.toMatch(/\n{3,}/);
  });

  it("ARCHITECTURE.md has one section per layer with a stable anchor", () => {
    const architecture = renderArchitectureMd(record, NAME);
    for (const layer of record.layers) expect(architecture).toContain(`### Layer \`${layer.id}\``);
    expect(architecture).toContain("docs/decisions/0001-architecture.md");
  });
});

describe("serverless ARCHITECTURE.md", () => {
  it.each(["convex", "supabase"] as const)("%s states plainly that the platform dictates the layout", (kind) => {
    const architecture = renderArchitectureMd(recordFor(kind));
    expect(architecture.split("\n\n")[1]).toBe(SERVERLESS_LAYOUT_STATEMENT);
    expect(architecture).toContain("## The platform model");
  });

  it.each(["express", "django", "gin"] as const)("%s describes the shared server layout instead", (kind) => {
    const architecture = renderArchitectureMd(recordFor(kind));
    expect(architecture).not.toContain(SERVERLESS_LAYOUT_STATEMENT);
    expect(architecture).toContain("Django, Express and Gin share this contract");
  });
});

describe("full-stack paths", () => {
  it("names the backend folder and prefixes note paths", () => {
    const record = recordFor("django");
    const agents = renderAgentsMd(record);
    expect(agents).toContain("Paths below are relative to `backend/`");
    expect(agents).toContain("`backend/modules/README.md`");
    expect(agents).toContain("cd backend && pdm run test");
    expect(Object.keys(renderFolderNotes(record))).toContain("backend/core/platform/README.md");
  });

  // sync renders an older project's files from its record's version: its pinned verify does not check the frontend.
  it("says that verify checks the frontend, from the release that does", () => {
    const record = recordFor("django");
    const says = (praxisVersion: string, frontend = record.frontend) =>
      renderAgentsMd({ ...record, praxisVersion, frontend }).includes("the frontend's own lint, type check and tests");
    expect(record.frontend).toBe("frontend");
    expect(["2.0.0", "2.5.1", "2.5.2", "2.6.0", "3.0.0"].map((version) => says(version))).toEqual([false, false, true, true, true]);
    expect(says("2.6.0", null)).toBe(false);
  });
});

describe("rules a check enforces, and guidance", () => {
  const rulesOf = (text: string, heading: string) => text.split(`## ${heading}\n`)[1].split("\n## ")[0];
  const at = (kind: (typeof KINDS)[number], praxisVersion: string) => ({ ...recordFor(kind), praxisVersion });
  const GUIDANCE = "Guidance: no check enforces these in full, so keep to them yourself:";

  it.each(KINDS)("%s: AGENTS.md and ARCHITECTURE.md tell the two apart, and keep every rule", (kind) => {
    const record = at(kind, "2.6.1");
    const [checked, guidance] = rulesOf(renderAgentsMd(record), "Rules").split(GUIDANCE);
    expect(checked).toContain("A check fails when one of these is broken:");
    expect(checked).toContain("Every feature has a test");
    const { rules, checkedRules } = STACK_DESCRIPTORS[kind];
    rules.forEach((rule, index) => expect(checkedRules.includes(index) ? checked : guidance).toContain(`- ${rule}`));
    const conventions = rulesOf(renderArchitectureMd(record), "Stack conventions").split(GUIDANCE);
    rules.forEach((rule, index) => expect(conventions[checkedRules.includes(index) ? 0 : 1]).toContain(`- ${rule}`));
  });

  // Nothing reads these: Supabase has no import checker, and the files of a Go package do not import each other.
  it.each([
    ["supabase", ["A feature never imports another feature's files.", "Call order inside a feature", "never import from `functions`", "policies wrap auth.uid()"]],
    ["gin", ["Call order inside a feature"]],
    ["convex", ["never import from `modules`", "never trust a user id from args"]],
    ["express", []],
    ["django", []],
  ] as const)("%s: a rule nothing checks is guidance, in both files", (kind, unchecked) => {
    const record = at(kind, "2.6.1");
    const [checked, guidance] = rulesOf(renderAgentsMd(record), "Rules").split(GUIDANCE);
    const architecture = rulesOf(renderArchitectureMd(record), "Dependency rules").split(GUIDANCE);
    for (const rule of unchecked) {
      expect(checked).not.toContain(rule);
      expect(guidance).toContain(rule);
      expect(architecture[0]).not.toContain(rule);
    }
    expect(architecture).toHaveLength(unchecked.length ? 2 : 1);
    for (const line of moduleRuleLines(record)) expect(architecture.join("")).toContain(line);
  });

  it("names what doctor --architecture finds from the release that finds it, and leaves older files as they are", () => {
    const says = (kind: (typeof KINDS)[number], version: string) => /also when it is passed in as an argument/.test(renderAgentsMd(at(kind, version)));
    expect(KINDS.map((kind) => says(kind, "2.6.1"))).toEqual([true, true, true, false, false]);
    expect(KINDS.map((kind) => says(kind, "2.6.0"))).toEqual([false, false, false, false, false]);
    for (const kind of KINDS) expect(renderAgentsMd(at(kind, "2.6.0")) + renderArchitectureMd(at(kind, "2.6.0"))).not.toContain("Guidance:");
  });
});

describe("decision records", () => {
  it("writes a later record for a change: numbered, named after the module, with what was gained", () => {
    const options = {
      praxisVersion: "2.0.0",
      number: 2,
      date: "2026-12-22",
      command: "praxiflow add capability.email-tasks",
      module: "capability.email-tasks",
      capabilitiesBefore: ["jwt-auth"],
      capabilitiesAfter: ["jwt-auth", "redis-cache", "background-jobs", "email-tasks"],
      modulesAdded: ["capability.redis-cache", "capability.background-jobs", "capability.email-tasks"],
      environment: [{ file: ".env.example", keys: ["REDIS_URL", "SMTP_HOST"] }, { file: "frontend/.env.example", keys: [] }],
    };
    expect(changeDecisionFile(2, "capability.email-tasks")).toBe("docs/decisions/0002-add-capability-email-tasks.md");
    expect(changeDecisionFile(12, "infra.terraform.aws")).toBe("docs/decisions/0012-add-infra-terraform-aws.md");
    const text = renderChangeDecisionRecord(options);
    expect(text).toMatch(/^# 0002\. Add capability\.email-tasks\n/);
    expect(text).toContain("- Recorded by: Praxis 2.0.0, `praxiflow add capability.email-tasks`");
    expect(text).toContain("- Capabilities gained: `redis-cache`, `background-jobs`, `email-tasks`");
    expect(text).toContain("- New environment variables: `REDIS_URL`, `SMTP_HOST` (`.env.example`)");
    expect(text).toContain("## Reasons\n\nNot recorded by praxiflow add.");
    expect(renderChangeDecisionRecord(options)).toBe(text);
    expect(() => renderChangeDecisionRecord({ ...options, number: 1 })).toThrow(/between 2 and 9999/);
    expect(() => renderChangeDecisionRecord({ ...options, date: "22/12/2026" })).toThrow(/ISO date/);
  });

  it("lists the plan's reasons and refuses a non-ISO date", () => {
    const record = recordFor("express");
    const text = renderDecisionRecord(record, DECISION);
    expect(text).toContain("| Redis | Needed by background jobs. |");
    expect(text).toContain("Date: 2026-12-21");
    expect(renderDecisionRecord(record, { date: "2026-12-21", reasons: [] })).toContain("No reasons were recorded");
    expect(() => renderDecisionRecord(record, { date: "21/12/2026", reasons: [] })).toThrow(/ISO date/);
  });

  it("escapes table cells", () => {
    const text = renderDecisionRecord(recordFor("express"), { date: "2026-12-21", reasons: [{ choice: "A | B", reason: "line one\nline two" }] });
    expect(text).toContain("| A \\| B | line one line two |");
  });

  it("the template matches the snapshot", async () => {
    await expect(renderDecisionTemplate()).toMatchFileSnapshot("__snapshots__/decision-template.md");
  });
});

describe("renderFoundationDocs", () => {
  it("returns every agent file keyed by project path", () => {
    const record = buildArchitectureRecord({ ...INPUTS.django });
    const files = renderFoundationDocs(record, { ...NAME, decision: DECISION });
    expect(Object.keys(files)).toEqual([
      "AGENTS.md",
      "ARCHITECTURE.md",
      "CLAUDE.md",
      FIRST_DECISION_FILE,
      DECISION_TEMPLATE_FILE,
      "backend/core/http/README.md",
      "backend/core/platform/README.md",
      "backend/modules/README.md",
    ]);
  });
});
