import path from "node:path";
import type { Finding } from "./types";

/**
 * Reads go-arch-lint's `check` output, which a Gin project's architecture
 * command prints (`go run github.com/fe3dback/go-arch-lint@<version> check`):
 *
 *   Component platform shouldn't depend on example.com/shop/internal/http in /abs/internal/platform/logger/bad.go:3
 *
 * Colours are stripped; each line becomes a finding with the file (relative to
 * the project), the line and the fix the layer table implies.
 */

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;
const VIOLATION = /Component\s+(\S+)\s+shouldn't depend on\s+(\S+)\s+in\s+(\S+?):(\d+)\s*$/;

export interface GoArchLintOptions {
  /** The project root: findings carry paths relative to it. */
  root: string;
  /** Where the command ran: go-arch-lint prints absolute paths, or paths relative to it. */
  cwd: string;
  /** The command, for fixes that say how to check again. */
  display: string;
}

/** Whether output is go-arch-lint's. */
export function isGoArchLintOutput(output: string): boolean {
  const text = output.replace(ANSI, "");
  return /total notices:|shouldn't depend on|Base: component imports/.test(text);
}

/** The layers a component may depend on are in ARCHITECTURE.md; the message names both ends. */
export function goArchLintFindings(output: string, options: GoArchLintOptions): Finding[] {
  const findings: Finding[] = [];
  for (const raw of output.replace(ANSI, "").split(/\r?\n/)) {
    const match = VIOLATION.exec(raw.trim());
    if (!match) continue;
    const [, component, target, file, line] = match;
    const absolute = path.isAbsolute(file) ? file : path.resolve(options.cwd, file.replace(/^\//, ""));
    const relative = path.relative(options.root, absolute).split(path.sep).join("/");
    findings.push({
      file: relative,
      line: Number(line),
      rule: `go-arch-lint/${component}`,
      message: `${relative} (layer ${component}) imports ${target}, which the layer rules in praxis.architecture.json do not allow ${component} to depend on.`,
      fix: `Move the code that needs ${target} to a layer that may import it (npx praxiflow explain ${relative} lists them), or depend on an interface the ${component} layer defines and pass the implementation in from cmd/api. Then run: ${options.display}`,
    });
  }
  return findings;
}
