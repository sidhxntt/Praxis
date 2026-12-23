// Pure analysis functions: log lines, response headers and password hashes.
// They hold the grading rules, so they are unit tested on their own.

// ---------------------------------------------------------------------------
// Structured logs

const REQUEST_KEYS = ["req", "request", "res", "response", "method", "url", "path", "statusCode", "status", "responseTime", "durationMs"];

function containsString(value, needles, depth = 0) {
  if (depth > 5 || value === null || value === undefined) return false;
  if (typeof value === "string") return needles.some((needle) => value.includes(needle));
  if (typeof value === "object") return Object.values(value).some((child) => containsString(child, needles, depth + 1));
  return false;
}

/**
 * Classifies container output. A line is structured when it parses as a JSON object.
 * A request line is a structured line that names a probed path or carries
 * request fields (method/url/status...).
 * Rule: pass when at least one request line exists and at least 90% of the
 * non-empty lines are structured.
 */
export function analyseLogs(text, { requestPaths = [] } = {}) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
  let structured = 0;
  let requestLines = 0;
  const unstructuredSamples = [];
  for (const line of lines) {
    let parsed = null;
    if (line.startsWith("{")) {
      try {
        parsed = JSON.parse(line);
      } catch {
        parsed = null;
      }
    }
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      structured += 1;
      const keys = Object.keys(parsed);
      const requestShaped = containsString(parsed, requestPaths)
        || keys.filter((key) => REQUEST_KEYS.includes(key)).length >= 2
        || (typeof parsed.req === "object" && parsed.req !== null);
      if (requestShaped) requestLines += 1;
    } else if (unstructuredSamples.length < 5) {
      unstructuredSamples.push(line.length > 160 ? `${line.slice(0, 157)}...` : line);
    }
  }
  const ratio = lines.length === 0 ? 0 : structured / lines.length;
  return {
    lines: lines.length,
    structured,
    ratio,
    requestLines,
    unstructuredSamples,
    ok: lines.length > 0 && requestLines > 0 && ratio >= 0.9,
  };
}

// ---------------------------------------------------------------------------
// Security headers

const STRICT_REFERRER = ["no-referrer", "same-origin", "strict-origin", "strict-origin-when-cross-origin"];

/**
 * The Helmet-equivalent defaults: no MIME sniffing, frame denial, a strict
 * referrer policy and HSTS (the probe runs the image in production mode).
 * X-Powered-By and Content-Security-Policy are recorded, not graded.
 */
export function evaluateSecurityHeaders(rawHeaders) {
  const headers = Object.fromEntries(Object.entries(rawHeaders).map(([name, value]) => [name.toLowerCase(), String(value)]));
  const csp = headers["content-security-policy"] ?? "";
  const frameOptions = (headers["x-frame-options"] ?? "").toUpperCase();
  const frameAncestors = /frame-ancestors\s+('none'|'self')/i.exec(csp);
  const referrerTokens = (headers["referrer-policy"] ?? "").split(",").map((token) => token.trim().toLowerCase()).filter(Boolean);
  const referrer = referrerTokens.at(-1) ?? "";
  const hstsAge = /max-age=(\d+)/i.exec(headers["strict-transport-security"] ?? "");
  const required = [
    { name: "X-Content-Type-Options", ok: (headers["x-content-type-options"] ?? "").toLowerCase() === "nosniff", value: headers["x-content-type-options"] ?? null, rule: "nosniff" },
    { name: "Frame denial", ok: frameOptions === "DENY" || frameOptions === "SAMEORIGIN" || Boolean(frameAncestors), value: headers["x-frame-options"] ?? (frameAncestors ? frameAncestors[0] : null), rule: "X-Frame-Options DENY/SAMEORIGIN or CSP frame-ancestors 'none'/'self'" },
    { name: "Referrer-Policy", ok: STRICT_REFERRER.includes(referrer), value: headers["referrer-policy"] ?? null, rule: STRICT_REFERRER.join(" | ") },
    { name: "Strict-Transport-Security", ok: Boolean(hstsAge) && Number(hstsAge[1]) > 0, value: headers["strict-transport-security"] ?? null, rule: "max-age > 0" },
  ];
  const informational = [
    { name: "X-Powered-By absent", ok: headers["x-powered-by"] === undefined, value: headers["x-powered-by"] ?? null },
    { name: "Content-Security-Policy present", ok: csp !== "", value: csp || null },
  ];
  return { ok: required.every((item) => item.ok), required, informational };
}

// ---------------------------------------------------------------------------
// Password hashing

const TEST_FILE = /(?:\.test\.|\.spec\.|(?:^|\/)(?:test|tests|__tests__)\/)/;

const METHOD_PATTERNS = [
  { method: "argon2", pattern: /(?:from\s+|require\(\s*)["'](?:argon2|@node-rs\/argon2|@phc\/argon2|hash-wasm)["']/ },
  { method: "bcrypt", pattern: /(?:from\s+|require\(\s*)["'](?:bcrypt|bcryptjs|@node-rs\/bcrypt)["']/ },
  { method: "scrypt", pattern: /\bscrypt(?:Sync)?\s*\(/ },
  { method: "pbkdf2", pattern: /\bpbkdf2(?:Sync)?\s*\(/ },
];
const WEAK_HASH = /createHash\(\s*["'](md5|sha1|sha256|sha512)["']\s*\)/;

/**
 * Finds how the source hashes passwords. Test files are ignored.
 * hashesPasswords is true when a password KDF is used, or when a file that
 * mentions passwords also hashes something.
 */
export function scanPasswordHashing(files) {
  const methods = new Set();
  const evidence = [];
  const weak = [];
  let mentionsPasswordHash = false;
  for (const { file, text } of files) {
    if (TEST_FILE.test(file)) continue;
    const lines = text.split("\n");
    const mentionsPassword = /password/i.test(text);
    if (mentionsPassword && /hash/i.test(text)) mentionsPasswordHash = true;
    lines.forEach((line, index) => {
      for (const { method, pattern } of METHOD_PATTERNS) {
        if (pattern.test(line)) {
          methods.add(method);
          if (evidence.length < 8) evidence.push(`${file}:${index + 1}: ${line.trim().slice(0, 140)}`);
        }
      }
      const weakMatch = WEAK_HASH.exec(line);
      if (weakMatch && mentionsPassword) weak.push(`${file}:${index + 1}: ${line.trim().slice(0, 140)}`);
    });
  }
  return { methods: [...methods].sort(), evidence, weak, hashesPasswords: methods.size > 0 || mentionsPasswordHash };
}

/**
 * Classifies a stored password hash. Thresholds follow the OWASP Password
 * Storage Cheat Sheet: Argon2id (preferred), scrypt, bcrypt with a work factor
 * of at least 10 (OWASP's option for legacy systems), PBKDF2-HMAC-SHA256 with
 * at least 600,000 iterations.
 */
export function classifyStoredHash(value) {
  const hash = String(value ?? "").trim();
  let match = /^\$argon2(id|i|d)\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(hash);
  if (match) {
    return { method: `argon2${match[1]}`, parameters: { m: Number(match[3]), t: Number(match[4]), p: Number(match[5]) }, acceptable: true };
  }
  match = /^\$2[abxy]\$(\d{2})\$/.exec(hash);
  if (match) {
    const cost = Number(match[1]);
    return { method: "bcrypt", parameters: { cost }, acceptable: cost >= 10, note: "OWASP lists bcrypt for legacy systems; Argon2id is its first choice" };
  }
  match = /^\$scrypt\$|^\$7\$/.exec(hash);
  if (match) return { method: "scrypt", parameters: {}, acceptable: true };
  match = /^(?:\$pbkdf2-sha256\$|pbkdf2_sha256\$)(\d+)\$/.exec(hash);
  if (match) {
    const iterations = Number(match[1]);
    return { method: "pbkdf2-sha256", parameters: { iterations }, acceptable: iterations >= 600_000 };
  }
  if (/^[0-9a-f]{32}$/i.test(hash)) return { method: "md5-like digest", parameters: {}, acceptable: false };
  if (/^[0-9a-f]{40}$/i.test(hash)) return { method: "sha1-like digest", parameters: {}, acceptable: false };
  if (/^[0-9a-f]{64}$/i.test(hash)) return { method: "sha256-like digest", parameters: {}, acceptable: false };
  return { method: "unrecognised", parameters: {}, acceptable: null };
}
