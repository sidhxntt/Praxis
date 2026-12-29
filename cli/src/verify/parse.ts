import path from "node:path";
import type { Finding } from "./types";

/**
 * Turns the output of the tools a project runs (TypeScript, ESLint, Ruff,
 * mypy, go vet, Vitest, pytest, go test) into findings with a file and a
 * line. A project's scripts are its own, so verify does not know which tool
 * a script runs: it recognises each tool by the shape of its output, and
 * falls back to the last lines of output when it recognises none.
 */

export interface ParseOptions {
  /** The project root: findings carry paths relative to it. */
  root: string;
  /** Where the command ran: tools print paths relative to it. */
  cwd: string;
  /** The fix for a finding at a file (and line), such as "Fix it, then run: npm run lint". */
  fix: (location: string) => string;
  /** Rule for a located line no known tool claims (go vet, go build, ...). Default "verify/error". */
  genericRule?: string;
}

/** At most this many findings per step; the rest are counted in one more finding. */
export const MAX_FINDINGS = 50;

function relativeFile(file: string, options: ParseOptions): string {
  const absolute = path.resolve(options.cwd, file);
  const relative = path.relative(options.root, absolute);
  return (relative.startsWith("..") ? absolute : relative).split(path.sep).join("/");
}

function location(file: string, line: number | null): string {
  return line === null ? file : `${file}:${line}`;
}

const SOURCE_FILE = String.raw`[^\s:()"'<>|]+\.(?:[cm]?[jt]sx?|py|go|vue|astro|svelte|json|ya?ml|sql|prisma|toml)`;

/** src/a.ts(12,5): error TS2322: message */
const TSC = new RegExp(String.raw`^(${SOURCE_FILE})\((\d+),\d+\): error (TS\d+): (.+)$`);
/** src/a.ts:12:5 - error TS2322: message (tsc --pretty) */
const TSC_PRETTY = new RegExp(String.raw`^(${SOURCE_FILE}):(\d+):\d+ - error (TS\d+): (.+)$`);
/** src/a.astro:12:5 - error ts(2322): message (astro check) */
const ASTRO_CHECK = new RegExp(String.raw`^(${SOURCE_FILE}):(\d+):\d+ - error ts\((\d+)\): (.+)$`);
/** ESLint stylish: a file path line, then "  12:5  error  message  rule". */
const ESLINT_FILE = new RegExp(String.raw`^(/\S+|[A-Za-z]:\\\S+|${SOURCE_FILE})$`);
const ESLINT_PROBLEM = /^\s+(\d+):\d+\s+(error|warning)\s+(.+?)(?:\s{2,}(\S+))?\s*$/;
/** Ruff and mypy: path.py:12:5: F401 message / path.py:12: error: message [code] */
const RUFF = new RegExp(String.raw`^(${SOURCE_FILE}):(\d+):\d+: ([A-Z]+\d+) (?:\[\*\] )?(.+)$`);
const MYPY = new RegExp(String.raw`^(${SOURCE_FILE}):(\d+): error: (.+?)(?:\s+\[([a-z-]+)\])?$`);
/** go vet, go build, go test details and similar: path:12:5: message or path:12: message */
const LOCATED = new RegExp(String.raw`^\s*(?:\./)?(${SOURCE_FILE}):(\d+)(?::\d+)?: (.+)$`);
/** Vitest / Jest: " FAIL  test/a.test.ts > suite > case" */
const VITEST_FAIL = new RegExp(String.raw`^\s*(?:FAIL|×|✗)\s+(${SOURCE_FILE})(?:\s+>\s+(.+))?$`);
/** Where the failure above it happened: " ❯ test/a.test.ts:12:5" */
const VITEST_AT = new RegExp(String.raw`^\s*❯ (${SOURCE_FILE}):(\d+):\d+$`);
/** pytest: "FAILED tests/test_a.py::test_x - AssertionError: ..." */
const PYTEST_FAIL = new RegExp(String.raw`^FAILED (${SOURCE_FILE})::(\S+)(?: - (.+))?$`);

export function findingsFromOutput(output: string, options: ParseOptions): Finding[] {
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const add = (file: string, line: number | null, rule: string, message: string) => {
    const relative = relativeFile(file, options);
    const key = `${relative}:${line}:${rule}:${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ file: relative, line, rule, message: message.trim(), fix: options.fix(location(relative, line)) });
  };

  let eslintFile: string | undefined;
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, "");
    if (line === "") {
      eslintFile = undefined;
      continue;
    }
    let match = TSC.exec(line) ?? TSC_PRETTY.exec(line);
    if (match) {
      add(match[1], Number(match[2]), `typescript/${match[3]}`, match[4]);
      continue;
    }
    match = ASTRO_CHECK.exec(line);
    if (match) {
      add(match[1], Number(match[2]), `typescript/TS${match[3]}`, match[4]);
      continue;
    }
    match = VITEST_AT.exec(line);
    if (match) {
      // The first frame in the test file itself: the failing assertion.
      const failed = findings[findings.length - 1];
      if (failed?.rule === "test/failed" && failed.line === null && failed.file === relativeFile(match[1], options)) {
        failed.line = Number(match[2]);
        failed.fix = options.fix(location(failed.file, failed.line));
      }
      continue;
    }
    if (eslintFile) {
      match = ESLINT_PROBLEM.exec(line);
      if (match) {
        // Warnings do not fail ESLint; only errors are findings.
        if (match[2] === "error") add(eslintFile, Number(match[1]), `eslint/${match[4] ?? "error"}`, match[3]);
        continue;
      }
    }
    match = ESLINT_FILE.exec(line);
    if (match && !line.startsWith(" ")) {
      eslintFile = match[1];
      continue;
    }
    match = RUFF.exec(line);
    if (match) {
      add(match[1], Number(match[2]), `ruff/${match[3]}`, match[4]);
      continue;
    }
    match = MYPY.exec(line);
    if (match) {
      add(match[1], Number(match[2]), `mypy/${match[4] ?? "error"}`, match[3]);
      continue;
    }
    match = PYTEST_FAIL.exec(line);
    if (match) {
      add(match[1], null, "pytest/failed", `${match[2]} failed${match[3] ? `: ${match[3]}` : ""}`);
      continue;
    }
    match = VITEST_FAIL.exec(line);
    if (match) {
      add(match[1], null, "test/failed", match[2] ? `${match[2]} failed` : "test file failed");
      continue;
    }
    match = LOCATED.exec(line);
    if (match && !/^\s*(?:at |❯ )/.test(line)) {
      add(match[1], Number(match[2]), options.genericRule ?? "verify/error", match[3]);
    }
  }
  return capFindings(findings);
}

/** Keeps MAX_FINDINGS findings and says how many more there were. */
export function capFindings(findings: Finding[]): Finding[] {
  if (findings.length <= MAX_FINDINGS) return findings;
  const rest = findings.length - MAX_FINDINGS + 1;
  const kept = findings.slice(0, MAX_FINDINGS - 1);
  kept.push({
    file: null,
    line: null,
    rule: "verify/more-findings",
    message: `${rest} more findings like the ones above.`,
    fix: kept[kept.length - 1]?.fix ?? "Fix the findings above, then run praxiflow verify again.",
  });
  return kept;
}

/** The last `count` non-empty lines of a command's output. */
export function tail(output: string, count = 20): string {
  const lines = output.split(/\r?\n/).map((line) => line.replace(/\s+$/, "")).filter((line) => line !== "");
  return lines.slice(-count).join("\n");
}
