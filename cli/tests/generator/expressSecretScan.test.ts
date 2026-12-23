import { readdirSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseConfigV4 } from "../../src/config/v4";
import { generateProject } from "../../src/generator/generate";

/*
 * Phase 1 probe follow-ups 2 and 3 (docs/superpowers/results/phase-1-probes.md):
 * a default-rules secret scan (gitleaks dir with no project config) reported
 * an empty JWT_SIGNING_KEY= in .env.example, whose generic-api-key rule reads
 * the next line as the value, and every bare SHA-256 digest next to a path
 * such as "src/http/middleware/auth.ts" in praxis.fingerprints.json. These
 * tests pin the two template rules that keep that scan clean; the scan itself
 * was run with gitleaks 8.30.1 on the same profiles (see the CHANGELOG).
 */

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const EVERY_EXPRESS_CAPABILITY = [
  "redis-cache", "background-jobs", "scheduled-jobs", "email-tasks", "object-storage", "search", "realtime", "kafka",
  "feature-flags", "seed-data", "sentry", "prometheus", "opentelemetry", "elk", "synthetic-monitoring", "load-testing",
  "compliance-audit", "nginx",
];

async function generate(name: string, backend: Record<string, unknown>, frontend?: Record<string, unknown>): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-secret-scan-"));
  roots.push(root);
  const record = parseConfigV4({
    schemaVersion: 4,
    name,
    shape: frontend ? "fullstack" : "backend",
    packageManager: "npm",
    backend: { architecture: "server", stack: "express", ...backend },
    ...(frontend ? { frontend } : {}),
  });
  return generateProject({ ...record, installDependencies: false, initializeGit: false } as never, { cwd: root });
}

function filesUnder(root: string): string[] {
  return readdirSync(root).flatMap((entry) => {
    const full = path.join(root, entry);
    return statSync(full).isDirectory() ? filesUnder(full).map((child) => `${entry}/${child}`) : [entry];
  });
}

/** The keywords of gitleaks's generic-api-key rule (8.30.1), on a variable name. */
const SECRET_KEYWORD = /access|auth|api|credential|creds|key|passw(?:or)?d|secret|token/i;

describe("a default-rules secret scan of a fresh Express project", () => {
  it.each([
    ["backend, JWT", () => generate("api", { auth: { provider: "jwt" } })],
    ["backend, every capability", () => generate("api", {
      auth: { provider: "jwt", social: true, fineGrained: true },
      capabilities: { requested: EVERY_EXPRESS_CAPABILITY },
    })],
    ["full-stack Next.js with Clerk", () => generate("shop", { auth: { provider: "clerk" } }, { framework: "next" })],
    ["full-stack Vite with Supabase Auth", () => generate("shop", { auth: { provider: "supabase" } }, { framework: "vite" })],
  ])("%s: no empty secret-named value without its note, and prefixed fingerprints", async (_label, make) => {
    const project = await make();
    const files = filesUnder(project);
    for (const file of files.filter((item) => path.posix.basename(item) === ".env.example")) {
      for (const line of readFileSync(path.join(project, file), "utf8").split("\n")) {
        const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
        if (!match || !SECRET_KEYWORD.test(match[1]) || match[1].startsWith("NEXT_PUBLIC_") || match[1].startsWith("VITE_")) continue;
        // KEY="" # what to set: Node and Compose read "", and the scanner cannot take the next line as the value.
        expect(match[2], `${file}: ${line}`).not.toBe("");
        if (match[2].startsWith('""')) expect(match[2], `${file}: ${line}`).toMatch(/^"" # \S/);
      }
    }
    const fingerprints = JSON.parse(readFileSync(path.join(project, "praxis.fingerprints.json"), "utf8")) as { files: Record<string, string | null> };
    for (const [file, digest] of Object.entries(fingerprints.files)) {
      if (digest !== null) expect(digest, file).toMatch(/^sha256:[0-9a-f]{64}$/);
    }
  });
});
