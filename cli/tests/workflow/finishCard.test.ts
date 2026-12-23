import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { quickConfig } from "../../src/config/schema";
import { formatFinishCard, MCP_SETUP, topLevelEntries } from "../../src/workflow/finishCard";
import { stripAnsi } from "../helpers/pty";

const cwd = path.join(path.sep, "work");
const destination = path.join(cwd, "shop");
const entries = ["backend/", "frontend/", "AGENTS.md", "ARCHITECTURE.md", "CLAUDE.md", "README.md", "package.json", "praxis.config.json", "turbo.json", ".github/"];

describe("the finish card", () => {
  it("plain: summary, short tree, how to start, the next three commands and the MCP line", () => {
    const card = formatFinishCard(quickConfig("shop"), destination, cwd, { color: false, width: 80, entries, showCommand: true });
    expect(card).toMatchSnapshot();
    expect(card).toContain(MCP_SETUP);
    expect(card).not.toMatch(/\x1b\[/);
  });

  it("in colour it says the same words", () => {
    const plain = formatFinishCard(quickConfig("shop"), destination, cwd, { color: false, width: 80, entries });
    const coloured = formatFinishCard(quickConfig("shop"), destination, cwd, { color: true, width: 80, entries });
    expect(coloured).toMatch(/\x1b\[/);
    expect(stripAnsi(coloured)).toBe(plain);
  });

  it("ASCII without Unicode, and the tree lists folders, then files, then hidden ones", () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "praxis-card-"));
    try {
      mkdirSync(path.join(root, "src"));
      mkdirSync(path.join(root, "node_modules"));
      writeFileSync(path.join(root, "README.md"), "");
      writeFileSync(path.join(root, ".env.example"), "");
      expect(topLevelEntries(root)).toEqual(["src/", "README.md", ".env.example"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
    const card = formatFinishCard(quickConfig("shop"), destination, cwd, { color: false, entries: ["a/", "b"], unicode: false });
    expect(card).toContain("|-- a/\n    `-- b");
    expect(card).not.toMatch(/[✓├└]/);
  });
});
