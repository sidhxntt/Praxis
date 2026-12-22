// Security: findings from four scanners, each pinned and each run in a
// container (except the dependency audit, which the project's own package
// manager runs). The grader reports counts by severity and the findings
// themselves; it never decides that a project is "secure".

import { existsSync } from "node:fs";
import { join } from "node:path";
import { docker } from "../lib/docker.mjs";
import { run } from "../lib/exec.mjs";

/** Pinned by tag and index digest (checked on Docker Hub on 2026-12-22). */
export const SCANNERS = {
  semgrep: "semgrep/semgrep:1.190.0@sha256:7addb2e70ff1a67e571b3b5ace219c6148b3cb0ba533008a6e1cf5d6ef164402",
  trivy: "aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36",
  gitleaks: "zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f",
};

/** The Semgrep rule packs, the same for every arm. */
export const SEMGREP_CONFIGS = ["p/typescript", "p/nodejs", "p/expressjs"];

const empty = (tool, reason) => ({ tool, ran: false, reason, findings: [], bySeverity: {} });

function countBy(findings, key) {
  const counts = {};
  for (const finding of findings) {
    const value = String(finding[key] ?? "unknown").toLowerCase();
    counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
}

/** Static analysis of the source. */
export async function semgrep(repo, { timeoutMs = 20 * 60_000 } = {}) {
  const args = ["run", "--rm", "--volume", `${repo}:/src:ro`, "--workdir", "/src", SCANNERS.semgrep, "semgrep", "scan", "--json", "--metrics=off", "--quiet"];
  for (const config of SEMGREP_CONFIGS) args.push("--config", config);
  const result = await docker(args, { timeoutMs });
  if (result.code > 1 && result.stdout.trim() === "") return empty("semgrep", `exit ${result.code}: ${result.stderr.trim().slice(-400)}`);
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    return empty("semgrep", "the output was not JSON");
  }
  const findings = (parsed.results ?? []).map((finding) => ({
    rule: finding.check_id,
    path: finding.path,
    line: finding.start?.line ?? null,
    severity: finding.extra?.severity ?? "unknown",
    message: finding.extra?.message ?? "",
  }));
  return { tool: "semgrep", ran: true, findings, bySeverity: countBy(findings, "severity"), errors: parsed.errors?.length ?? 0 };
}

/** Vulnerabilities and misconfigurations in the repository as it is committed. */
export async function trivy(repo, { timeoutMs = 20 * 60_000 } = {}) {
  const result = await docker([
    "run", "--rm",
    "--volume", `${repo}:/src:ro`,
    "--workdir", "/src",
    SCANNERS.trivy, "filesystem", "--scanners", "vuln,secret,misconfig", "--format", "json", "--quiet", "/src",
  ], { timeoutMs });
  if (result.code !== 0 && result.stdout.trim() === "") return empty("trivy", `exit ${result.code}: ${result.stderr.trim().slice(-400)}`);
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    return empty("trivy", "the output was not JSON");
  }
  const findings = [];
  for (const target of parsed.Results ?? []) {
    for (const vulnerability of target.Vulnerabilities ?? []) {
      findings.push({ kind: "vulnerability", id: vulnerability.VulnerabilityID, package: vulnerability.PkgName, severity: vulnerability.Severity, path: target.Target });
    }
    for (const misconfiguration of target.Misconfigurations ?? []) {
      findings.push({ kind: "misconfiguration", id: misconfiguration.ID, severity: misconfiguration.Severity, path: target.Target, message: misconfiguration.Title });
    }
    for (const secret of target.Secrets ?? []) {
      findings.push({ kind: "secret", id: secret.RuleID, severity: secret.Severity, path: target.Target, line: secret.StartLine });
    }
  }
  return { tool: "trivy", ran: true, findings, bySeverity: countBy(findings, "severity") };
}

/** Secrets committed to the repository, with gitleaks' default rules. */
export async function gitleaks(repo, { timeoutMs = 10 * 60_000 } = {}) {
  const result = await docker([
    "run", "--rm",
    "--volume", `${repo}:/scan:ro`,
    "--workdir", "/scan",
    SCANNERS.gitleaks, "dir", "--no-banner", "--redact", "--report-format", "json", "--report-path", "/dev/stdout", ".",
  ], { timeoutMs });
  let parsed = [];
  try {
    parsed = JSON.parse(result.stdout.slice(result.stdout.indexOf("[")) || "[]");
  } catch {
    if (result.code > 1) return empty("gitleaks", `exit ${result.code}: ${result.stderr.trim().slice(-400)}`);
  }
  const findings = (parsed ?? []).map((finding) => ({ rule: finding.RuleID, path: finding.File, line: finding.StartLine, severity: "high" }));
  return { tool: "gitleaks", ran: true, findings, bySeverity: countBy(findings, "severity") };
}

/** Known vulnerabilities in the dependency tree, from the project's own manifest. */
export async function dependencyAudit(repo, { timeoutMs = 10 * 60_000 } = {}) {
  if (!existsSync(join(repo, "package.json"))) return empty("npm-audit", "the project has no package.json");
  const result = await run("npm", ["audit", "--json", "--audit-level=info"], { cwd: repo, timeoutMs, env: { NODE_ENV: "development" } });
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    return empty("npm-audit", `exit ${result.code}: ${result.stderr.trim().slice(-400)}`);
  }
  const vulnerabilities = parsed.vulnerabilities ?? {};
  const findings = Object.entries(vulnerabilities).map(([name, entry]) => ({ package: name, severity: entry.severity, via: (entry.via ?? []).map((item) => (typeof item === "string" ? item : item.title)).slice(0, 3) }));
  return {
    tool: "npm-audit",
    ran: true,
    findings,
    bySeverity: parsed.metadata?.vulnerabilities ?? countBy(findings, "severity"),
  };
}

/**
 * Runs every scanner over a repository copy.
 * @param {string} repo
 * @param {{ skip?: string[], log?: (message: string) => void }} [options]
 */
export async function securityOf(repo, options = {}) {
  const skip = new Set(options.skip ?? []);
  const log = options.log ?? (() => {});
  const results = {};
  for (const [name, scan] of Object.entries({ semgrep, trivy, gitleaks, "npm-audit": dependencyAudit })) {
    if (skip.has(name)) {
      results[name] = empty(name, "skipped");
      continue;
    }
    log(`${name}`);
    results[name] = await scan(repo);
  }
  const total = Object.values(results).reduce((sum, result) => sum + result.findings.length, 0);
  return { scanners: SCANNERS, configs: SEMGREP_CONFIGS, results, totalFindings: total };
}
