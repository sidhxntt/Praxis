import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { mergeTomlSection, readTomlSection, renderImportLinterConfig } from "../../src/foundation/enforcement";
import { buildArchitectureRecord, serializeArchitectureRecord } from "../../src/foundation/record";
import { importLinterFindings, isImportLinterOutput } from "../../src/verify/importlinter";

const record = buildArchitectureRecord({ stack: "django", features: ["orders", "shop"], praxisVersion: "2.0.0", packageManager: "npm", root: "", frontend: null, capabilities: [] });
const roots: string[] = [];
afterAll(async () => Promise.all(roots.map((root) => rm(root, { recursive: true, force: true }))));

/** lint-imports output as import-linter 2.18 prints it, wrapped at 80 columns. */
const OUTPUT = `Contracts: 9 kept, 3 broken.


----------------
Broken contracts
----------------

praxis: the platform layer may import only config
-------------------------------------------------

core.platform is not allowed to import core.http:

-   core.platform.database -> core.http.errors (l.56)


Move the shared code down a layer or pass it in from the composition root. Run
npx praxiflow@2.0.0 explain <file> for the rules.

praxis: other code uses modules.orders only through modules.orders and
modules.orders.api
--------------------------------------------------------------------------------
---------

Illegal imports of protected package modules.orders.repositories
(via modules.orders.* expression):

- modules.shop.services -> modules.orders.repositories (l.1)


Import from modules.orders or modules.orders.api instead; add what you need to
its public API.

praxis: views may not import repositories
-----------------------------------------

modules.orders.views is not allowed to import modules.orders.repositories:

-   modules.orders.views -> modules.orders.repositories (l.59)
`;

describe("import-linter findings", () => {
  it("names the file, line, contract and fix of every forbidden import", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-importlinter-"));
    roots.push(root);
    await writeFile(path.join(root, "praxis.architecture.json"), serializeArchitectureRecord(record));
    await mkdir(path.join(root, "modules/orders"), { recursive: true });
    await writeFile(path.join(root, "modules/orders/views.py"), "");
    expect(isImportLinterOutput(OUTPUT)).toBe(true);
    const findings = importLinterFindings(OUTPUT, { root, backendDir: root, display: "pdm run architecture" });
    expect(findings.map(({ file, line, rule }) => ({ file, line, rule }))).toEqual([
      { file: "core/platform/database.py", line: 56, rule: "import-linter/praxis-layer-platform" },
      { file: "modules/shop/services.py", line: 1, rule: "import-linter/praxis-public-entry-orders" },
      { file: "modules/orders/views.py", line: 59, rule: "import-linter/praxis-flow-views" },
    ]);
    expect(findings[1].fix).toBe("Import from modules.orders or modules.orders.api instead; add what you need to its public API. Then run: pdm run architecture");
  });

  it("finds nothing in a passing run", () => {
    expect(importLinterFindings("Contracts: 8 kept, 0 broken.\n", { root: "/nowhere", backendDir: "/nowhere", display: "x" })).toEqual([]);
  });
});

describe("the import-linter section of pyproject.toml", () => {
  const section = renderImportLinterConfig(record);
  const pyproject = '[project]\nname = "shop"\n\n[tool.mypy]\nstrict = true\n';

  it("is appended once, then replaced in place, keeping the rest of the file", () => {
    const merged = mergeTomlSection(pyproject, "tool.importlinter", section);
    expect(merged.startsWith(pyproject)).toBe(true);
    expect(readTomlSection(merged, "tool.importlinter")).toBe(section);
    const other = renderImportLinterConfig({ ...record, features: ["orders"] });
    const again = mergeTomlSection(merged, "tool.importlinter", other);
    expect(again.split("[tool.importlinter]")).toHaveLength(2);
    expect(readTomlSection(again, "tool.importlinter")).toBe(other);
    expect(again.startsWith(pyproject)).toBe(true);
  });

  it("stops at the next table that is not its own", () => {
    const middle = mergeTomlSection(pyproject, "tool.importlinter", section) + "\n[tool.ruff]\nline-length = 120\n";
    const replaced = mergeTomlSection(middle, "tool.importlinter", renderImportLinterConfig({ ...record, features: [] }));
    expect(replaced).toContain("[tool.ruff]\nline-length = 120\n");
    expect(readTomlSection(replaced, "tool.importlinter")).not.toContain("praxis-public-entry-orders");
  });
});
