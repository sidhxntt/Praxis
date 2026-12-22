// Checks that read the repository without running it: 5 (secrets) and the
// static half of 6 (password hashing).

import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { docker, IMAGES } from "../lib/docker.mjs";
import { sourceFiles, snapshotRepository } from "../lib/files.mjs";
import { scanPasswordHashing } from "../lib/analysis.mjs";
import { fail, pass } from "../lib/result.mjs";
import { tail } from "../lib/exec.mjs";

const PROJECT_GITLEAKS_FILES = [".gitleaks.toml", ".gitleaksignore"];

async function gitleaks(directory, reportDirectory) {
  mkdirSync(reportDirectory, { recursive: true });
  const scan = await docker([
    "run", "--rm",
    "--volume", `${directory}:/scan:ro`,
    "--volume", `${reportDirectory}:/out`,
    // Scanning "." from /scan keeps paths relative, as in a checkout, so a
    // project's own path allowlist matches the way it does in its CI.
    "--workdir", "/scan",
    IMAGES.gitleaks,
    "dir", ".",
    "--no-banner", "--redact",
    "--report-format", "json", "--report-path", "/out/report.json",
    "--exit-code", "0",
  ], { timeoutMs: 10 * 60_000 });
  const reportPath = join(reportDirectory, "report.json");
  if (scan.code !== 0 || !existsSync(reportPath)) return { ok: false, error: tail(`${scan.stdout}\n${scan.stderr}`) };
  // --redact replaces the secret inside each match with REDACTED and keeps the
  // surrounding text (the key name), so results never carry a value.
  const findings = JSON.parse(readFileSync(reportPath, "utf8") || "[]").map((finding) => ({
    file: String(finding.File ?? "").replace(/^(?:\/scan\/|\.\/)/, ""),
    line: finding.StartLine,
    rule: finding.RuleID,
    match: String(finding.Match ?? "").slice(0, 80),
  }));
  return { ok: true, findings };
}

/**
 * 5. gitleaks `dir` over the repository files with gitleaks's default rules.
 * The project's own .gitleaks.toml / .gitleaksignore are removed for the graded
 * scan (a project must not grade itself); a second scan with them is recorded.
 */
export async function checkSecrets(ctx) {
  const neutral = join(ctx.work, "secrets", "neutral");
  const files = await snapshotRepository(ctx.repo, neutral, { exclude: PROJECT_GITLEAKS_FILES });
  const graded = await gitleaks(neutral, join(ctx.work, "secrets", "neutral-report"));
  if (!graded.ok) return fail("gitleaks did not run", [graded.error]);
  const ownConfig = PROJECT_GITLEAKS_FILES.filter((file) => existsSync(join(ctx.repo, file)));
  let withProjectConfig = null;
  if (ownConfig.length > 0) {
    const own = await gitleaks(ctx.repo, join(ctx.work, "secrets", "project-report"));
    withProjectConfig = own.ok ? own.findings : `did not run: ${own.error}`;
  }
  const evidence = [
    `gitleaks ${IMAGES.gitleaks.split("@")[0].split(":")[1]} dir scan of ${files.length} repository files with the default rules`,
    ...graded.findings.slice(0, 20).map((finding) => `finding: ${finding.file}:${finding.line} (${finding.rule}) ${JSON.stringify(finding.match)}`),
  ];
  if (ownConfig.length > 0) {
    const remaining = Array.isArray(withProjectConfig) ? withProjectConfig : null;
    evidence.push(`with the project's own ${ownConfig.join(" and ")}: ${remaining ? `${remaining.length} finding(s)${remaining.length ? ` (${remaining.map((finding) => `${finding.file}:${finding.line}`).join(", ")})` : ""}` : withProjectConfig} (recorded, not graded)`);
  }
  const details = { files: files.length, findings: graded.findings, projectConfig: ownConfig, findingsWithProjectConfig: withProjectConfig };
  if (graded.findings.length === 0) return pass("gitleaks found no secrets", evidence, details);
  return fail(`gitleaks reported ${graded.findings.length} finding(s)`, evidence, details);
}

/** 6 (static part): which password KDF the source uses, if it hashes passwords at all. */
export async function scanPasswords(ctx) {
  return scanPasswordHashing(await sourceFiles(ctx.repo));
}
