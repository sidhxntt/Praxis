import path from "node:path";
import { describe, expect, it } from "vitest";
import { capFindings, findingsFromOutput, MAX_FINDINGS, tail } from "../../src/verify/parse";
import type { Finding } from "../../src/verify/types";

const root = path.resolve("/work/shop");
const options = { root, cwd: root, fix: (location: string) => `fix ${location}` };

describe("findingsFromOutput", () => {
  it("reads TypeScript errors, plain and pretty", () => {
    const output = [
      "src/server.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.",
      "src/app.ts:3:1 - error TS2304: Cannot find name 'x'.",
      "Found 2 errors.",
    ].join("\n");
    expect(findingsFromOutput(output, options)).toEqual([
      { file: "src/server.ts", line: 12, rule: "typescript/TS2322", message: "Type 'string' is not assignable to type 'number'.", fix: "fix src/server.ts:12" },
      { file: "src/app.ts", line: 3, rule: "typescript/TS2304", message: "Cannot find name 'x'.", fix: "fix src/app.ts:3" },
    ]);
  });

  it("reads ESLint's stylish output, errors only, with paths relative to the project", () => {
    const output = [
      "",
      `${root}/src/server.ts`,
      "  92:7   error    'unusedThing' is assigned a value but never used  @typescript-eslint/no-unused-vars",
      "  93:1   warning  Unexpected console statement                       no-console",
      "",
      "✖ 2 problems (1 error, 1 warning)",
    ].join("\n");
    expect(findingsFromOutput(output, options)).toEqual([{
      file: "src/server.ts",
      line: 92,
      rule: "eslint/@typescript-eslint/no-unused-vars",
      message: "'unusedThing' is assigned a value but never used",
      fix: "fix src/server.ts:92",
    }]);
  });

  it("reads Ruff, mypy, pytest, go vet and Vitest failures", () => {
    const output = [
      "core/views.py:4:1: F401 [*] `os` imported but unused",
      "core/models.py:10: error: Incompatible return value type  [return-value]",
      "FAILED tests/test_health.py::test_ready - AssertionError: 503 != 200",
      "./internal/http/server.go:41:2: unreachable code",
      " FAIL  test/health.test.ts > health > returns 200",
      "    at Object.<anonymous> (test/health.test.ts:10:3)",
    ].join("\n");
    const findings = findingsFromOutput(output, { ...options, genericRule: "go/vet" });
    expect(findings.map((finding) => [finding.file, finding.line, finding.rule])).toEqual([
      ["core/views.py", 4, "ruff/F401"],
      ["core/models.py", 10, "mypy/return-value"],
      ["tests/test_health.py", null, "pytest/failed"],
      ["internal/http/server.go", 41, "go/vet"],
      ["test/health.test.ts", null, "test/failed"],
    ]);
    expect(findings[2].message).toBe("test_ready failed: AssertionError: 503 != 200");
    expect(findings[4].message).toBe("health > returns 200 failed");
  });

  it("resolves paths from the folder the command ran in", () => {
    const findings = findingsFromOutput("main.go:3:1: syntax error", { ...options, cwd: path.join(root, "backend") });
    expect(findings[0].file).toBe("backend/main.go");
  });

  it("finds nothing in output it does not recognise, and drops duplicates", () => {
    expect(findingsFromOutput("npm ERR! something went wrong\nhttp://localhost:8080/health: 500", options)).toEqual([]);
    const line = "src/a.ts(1,1): error TS1005: ';' expected.";
    expect(findingsFromOutput(`${line}\n${line}`, options)).toHaveLength(1);
  });
});

describe("capFindings and tail", () => {
  it("keeps the first findings and counts the rest", () => {
    const many: Finding[] = Array.from({ length: MAX_FINDINGS + 10 }, (_, index) => ({
      file: "a.ts", line: index + 1, rule: "r", message: "m", fix: "f",
    }));
    const capped = capFindings(many);
    expect(capped).toHaveLength(MAX_FINDINGS);
    expect(capped[MAX_FINDINGS - 1]).toMatchObject({ rule: "verify/more-findings", message: "11 more findings like the ones above." });
  });

  it("returns the last non-empty lines", () => {
    expect(tail("a\n\nb\nc\n\n", 2)).toBe("b\nc");
  });
});
