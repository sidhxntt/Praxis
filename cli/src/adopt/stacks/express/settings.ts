import type { LogicDifference, LogicFunction } from "../../logic";
import { lineAt, withoutComments } from "../../routes";

/*
 * Limits Praxis's own code brings with it. The template's configuration ends a
 * query after 5 seconds and its server stops when the database is away, and an
 * application that had neither gets both with the files it copies. No test
 * waits for a slow query, and no function of the old code changed, so nothing
 * else in an adoption would say so. This reads the defaults and lists them
 * with the code to read; it stops nothing, because a person may want them.
 */

type Files = ReadonlyMap<string, string>;

/** "90_000" and "90 * 1000"; undefined for anything that has to be run to be known. */
function amount(text: string | undefined): number | undefined {
  return text && /^[\d_\s*]+$/.test(text) ? text.split("*").reduce((product, part) => product * Number(part.replace(/[_\s]/g, "")), 1) : undefined;
}

interface Found {
  file: string;
  line: number;
  text: string | undefined;
  value: number | undefined;
}

/** The first place that matches, with what it says, and as a number. */
function find(files: Files, pattern: RegExp): Found | undefined {
  for (const [file, text] of files) {
    const source = withoutComments(text);
    const match = pattern.exec(source);
    if (match) return { file, line: lineAt(source, match.index), text: match[1], value: amount(match[1]) };
  }
  return undefined;
}

/** HTTP timeouts: the variable of Praxis's configuration, the property of Node's server, and what Node does without one. */
const SERVER = [["HTTP_REQUEST_TIMEOUT_MS", "requestTimeout", 300_000], ["HTTP_HEADERS_TIMEOUT_MS", "headersTimeout", 60_000], ["HTTP_KEEP_ALIVE_TIMEOUT_MS", "keepAliveTimeout", 5_000]] as const;

/** `before` and `after`: the backend's own code then and now. */
export function broughtAlong(before: Files, after: Files): LogicFunction[] {
  const now = new Map([...after].filter(([file]) => /(?:^|\/)src\/(?:config\/index|server)\.ts$/.test(file)));
  // DATABASE_CONNECT_TIMEOUT_MS: duration(5_000), and ….default(5_000), however the project writes it now.
  const setting = (name: string) => find(now, new RegExp(`\\b${name}\\s*:\\s*(?:duration\\(|[^,\\n]*?\\.default\\()\\s*([\\d_][\\d_\\s*]*)`));
  const found: LogicFunction[] = [];
  const list = (name: string, was: Found | undefined, is: Found, kind: LogicDifference["kind"], old: string | null, text: string) => {
    const place = { file: is.file, line: is.line };
    const known = found.find((item) => item.name === name);
    const difference: LogicDifference = { kind, before: old, after: text, ...place, elsewhere: null };
    if (known) known.differences.push(difference);
    else found.push({ name, before: was ? { file: was.file, line: was.line } : null, after: place, differences: [difference] });
  };

  // Prisma without a driver adapter waits 5 seconds for a connection by itself.
  const own = [["DATABASE_STATEMENT_TIMEOUT_MS", /\b(?:statement_timeout|query_timeout)\b/, true], ["DATABASE_CONNECT_TIMEOUT_MS", /\b(?:connectionTimeoutMillis|connect_timeout)\b/, find(before, /@prisma\/adapter-pg|\bnew\s+(?:pg\s*\.\s*)?(?:Pool|Client)\s*\(/) !== undefined]] as const;
  for (const [name, had, asked] of own) {
    const is = setting(name);
    if (asked && is?.value && !find(before, had)) list("the limits on the database, which had none", undefined, is, "number", null, `${name}: ${is.value}`);
  }
  for (const [name, property, node] of SERVER) {
    const is = setting(name);
    const was = find(before, new RegExp(`\\b${property}\\s*[:=]\\s*([\\d_][\\d_\\s*]*)?`));
    const then = was ? was.value : node;
    if (is?.value !== undefined && then !== undefined && is.value !== then) list("the timeouts of the HTTP server", was, is, "number", `${property}: ${then}${was ? "" : " (Node's own)"}`, `${name}: ${is.value}`);
  }
  // Without it, every caller has the address of the proxy: one limit for all of them.
  const proxy = find(before, /\.\s*set\(\s*["']trust proxy["']\s*,\s*(true|\d+|["'][^"'\n]*["'])\s*\)/);
  const trusted = find(now, /\bTRUSTED_PROXIES\s*:\s*(?:[^\n]*,\s*["']([^"'\n]*)["'])?/);
  if (proxy?.text && trusted) {
    const [old, text] = [proxy.text.replace(/["']/g, ""), trusted.text ?? ""];
    if (old !== text) list("the proxies whose word is taken for a caller's address", proxy, trusted, "text", `trust proxy: ${old}`, `TRUSTED_PROXIES: "${text}"`);
  }
  // The template's server ends itself when the database does not answer at the start.
  const start = find(now, /\blifecycle\s*\.\s*register\(\s*(?:database\s*\)|createDatabase\s*\()/);
  if (start && !find(before, /\$connect\s*\(|\b(?:pool|client|db|database)\s*\.\s*connect\s*\(/)) list("starting while the database is away, which worked", undefined, start, "call", null, "lifecycle.register(createDatabase())");
  return found;
}
