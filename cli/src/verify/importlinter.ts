import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { importLinterConfig } from "../foundation/enforcement";
import { ARCHITECTURE_RECORD_FILE, parseArchitectureRecord } from "../foundation/record";
import type { Finding } from "./types";

/**
 * Turns `lint-imports` output (import-linter, Django's architecture check)
 * into findings: one per forbidden import, with the importing file, the line,
 * the contract as the rule and the contract's guidance as the fix. The
 * contracts come from praxis.architecture.json (the same function writes them
 * into pyproject.toml), so their names can be found in the report even when
 * import-linter wraps them to the terminal width.
 */

export function isImportLinterOutput(output: string): boolean {
  return /Broken contracts\s*\n-{3,}/.test(output) || /^Contracts: \d+ kept, \d+ broken\.?$/m.test(output);
}

const IMPORT = /([A-Za-z_][\w.]*)\s+->\s+([A-Za-z_][\w.]*)\s+\(l\.(\d+)/g;

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

function moduleFile(module: string, backendDir: string, root: string): string {
  const base = module.split(".").join("/");
  const candidates = [`${base}.py`, `${base}/__init__.py`];
  const found = candidates.find((candidate) => existsSync(path.join(backendDir, candidate))) ?? candidates[0];
  return path.relative(root, path.join(backendDir, found)).split(path.sep).join("/");
}

export function importLinterFindings(
  output: string,
  options: { root: string; backendDir: string; display: string },
): Finding[] {
  const start = output.search(/Broken contracts\s*\n-{3,}/);
  if (start === -1) return [];
  const broken = squash(output.slice(start).replace(/^-{3,}$/gm, " "));
  let contracts;
  try {
    const record = parseArchitectureRecord(JSON.parse(readFileSync(path.join(options.root, ARCHITECTURE_RECORD_FILE), "utf8")));
    contracts = importLinterConfig(record).contracts;
  } catch {
    return [];
  }
  const located = contracts
    .map((contract) => ({ contract, at: broken.indexOf(squash(contract.name)) }))
    .filter((item) => item.at !== -1)
    .sort((left, right) => left.at - right.at);
  const findings: Finding[] = [];
  located.forEach(({ contract, at }, index) => {
    const end = located[index + 1]?.at ?? broken.length;
    const section = broken.slice(at + squash(contract.name).length, end);
    const seen = new Set<string>();
    for (const match of section.matchAll(IMPORT)) {
      const [, importer, imported, line] = match;
      const key = `${importer}>${imported}:${line}`;
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({
        file: moduleFile(importer, options.backendDir, options.root),
        line: Number(line),
        rule: `import-linter/${contract.id}`,
        message: `${importer} imports ${imported}, which "${contract.name}" forbids.`,
        fix: `${String(contract.broken_contract_guidance ?? "Follow the layer rules in ARCHITECTURE.md.")} Then run: ${options.display}`,
      });
    }
  });
  return findings;
}
