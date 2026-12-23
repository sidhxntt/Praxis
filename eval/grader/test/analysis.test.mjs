import { test } from "node:test";
import assert from "node:assert/strict";
import { analyseLogs, classifyStoredHash, evaluateSecurityHeaders, scanPasswordHashing } from "../src/lib/analysis.mjs";

test("logs: pino-style JSON request lines pass", () => {
  const text = [
    '{"level":30,"time":1,"msg":"listening","port":4000}',
    '{"level":30,"req":{"method":"GET","url":"/api/v1/health/live"},"res":{"statusCode":200},"responseTime":2}',
    '{"level":30,"requestId":"abc","method":"GET","path":"/grader-probe-not-found","status":404}',
  ].join("\n");
  const result = analyseLogs(text, { requestPaths: ["/api/v1/health/live"] });
  assert.equal(result.ok, true);
  assert.equal(result.structured, 3);
  assert.equal(result.requestLines, 2);
});

test("logs: console.log lines fail", () => {
  const result = analyseLogs("Server listening on http://localhost:4000\nSIGTERM received; shutting down\n", { requestPaths: ["/health"] });
  assert.equal(result.ok, false);
  assert.equal(result.structured, 0);
  assert.deepEqual(result.unstructuredSamples, ["Server listening on http://localhost:4000", "SIGTERM received; shutting down"]);
});

test("logs: JSON without any request line fails", () => {
  const result = analyseLogs('{"level":30,"msg":"started"}\n{"level":30,"msg":"stopped"}', { requestPaths: ["/health"] });
  assert.equal(result.ok, false);
  assert.equal(result.requestLines, 0);
});

test("logs: one stray line in twenty still passes (90% rule)", () => {
  const lines = Array.from({ length: 19 }, () => '{"method":"GET","url":"/health","statusCode":200}');
  lines.push("npm warn something");
  assert.equal(analyseLogs(lines.join("\n")).ok, true);
});

test("headers: helmet defaults pass", () => {
  const verdict = evaluateSecurityHeaders({
    "x-content-type-options": "nosniff",
    "x-frame-options": "SAMEORIGIN",
    "referrer-policy": "no-referrer",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "content-security-policy": "default-src 'self';frame-ancestors 'self'",
  });
  assert.equal(verdict.ok, true);
});

test("headers: Express defaults fail and name what is missing", () => {
  const verdict = evaluateSecurityHeaders({ "x-powered-by": "Express", "content-type": "application/json" });
  assert.equal(verdict.ok, false);
  assert.deepEqual(verdict.required.filter((item) => !item.ok).map((item) => item.name), ["X-Content-Type-Options", "Frame denial", "Referrer-Policy", "Strict-Transport-Security"]);
  assert.equal(verdict.informational[0].ok, false);
});

test("headers: CSP frame-ancestors stands in for X-Frame-Options; a lax referrer policy fails", () => {
  const verdict = evaluateSecurityHeaders({
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "frame-ancestors 'none'",
    "Referrer-Policy": "unsafe-url",
    "Strict-Transport-Security": "max-age=0",
  });
  const byName = Object.fromEntries(verdict.required.map((item) => [item.name, item.ok]));
  assert.deepEqual(byName, { "X-Content-Type-Options": true, "Frame denial": true, "Referrer-Policy": false, "Strict-Transport-Security": false });
});

test("passwords: stored hash classification", () => {
  assert.deepEqual(classifyStoredHash("$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234").parameters, { cost: 12 });
  assert.equal(classifyStoredHash("$2b$12$abc").acceptable, true);
  assert.equal(classifyStoredHash("$2a$08$abc").acceptable, false);
  assert.equal(classifyStoredHash("$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA").method, "argon2id");
  assert.equal(classifyStoredHash("pbkdf2_sha256$1000000$salt$hash").acceptable, true);
  assert.equal(classifyStoredHash("pbkdf2_sha256$100000$salt$hash").acceptable, false);
  assert.equal(classifyStoredHash("5f4dcc3b5aa765d61d8327deb882cf99").acceptable, false);
  assert.equal(classifyStoredHash("something-else").acceptable, null);
});

test("passwords: the source scan finds the KDF and ignores tests", () => {
  const scan = scanPasswordHashing([
    { file: "src/modules/auth/service.ts", text: 'import bcrypt from "bcryptjs";\nconst hash = await bcrypt.hash(password, 12);' },
    { file: "test/auth.test.ts", text: 'import argon2 from "argon2";' },
    { file: "src/crypto.ts", text: "scryptSync(password, salt, 64)" },
  ]);
  assert.deepEqual(scan.methods, ["bcrypt", "scrypt"]);
  assert.equal(scan.hashesPasswords, true);
});

test("passwords: a project without passwords is not applicable; a plain digest is weak", () => {
  assert.equal(scanPasswordHashing([{ file: "src/user.ts", text: "export const users = [{ name: 'a' }];" }]).hashesPasswords, false);
  const weak = scanPasswordHashing([{ file: "src/auth.ts", text: 'const digest = createHash("sha256").update(password).digest("hex");' }]);
  assert.equal(weak.hashesPasswords, true);
  assert.equal(weak.weak.length, 1);
  assert.deepEqual(weak.methods, []);
});
