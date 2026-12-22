import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
 * frontend.next lints on ESLint 10 with packages whose eslint peer accepts
 * it, so `npm ls` in a generated project reports no invalid peer, alone and
 * in a full-stack workspace beside an Express or Convex backend (which pin
 * ESLint 10 too, so npm installs one copy). eslint-config-next is not used:
 * eslint-plugin-react, eslint-plugin-import and eslint-plugin-jsx-a11y, which
 * it depends on, accept ESLint up to ^9, and in a workspace npm hoists one
 * ESLint for every side.
 */

const templates = path.resolve(__dirname, "../../templates");

type Manifest = { packages: Array<{ dependencies?: Record<string, string>; devDependencies?: Record<string, string> }> };

function pins(module: string): Record<string, string> {
  const manifest = JSON.parse(readFileSync(path.join(templates, module, "manifest.json"), "utf8")) as Manifest;
  return Object.assign({}, ...manifest.packages.map((entry) => ({ ...entry.dependencies, ...entry.devDependencies })));
}

/**
 * The eslint peer range of each lint package at its pinned version, from
 * `npm view <package>@<version> peerDependencies` on 23 December 2026
 * (@next/eslint-plugin-next declares none). Re-check when a pin changes.
 */
const ESLINT_PEERS: Record<string, string> = {
  "@eslint/js@10.0.1": "^10.0.0",
  "@next/eslint-plugin-next@16.5.2": "*",
  "eslint-plugin-react-hooks@7.1.1": "^3.0.0 || ^4.0.0 || ^5.0.0 || ^6.0.0 || ^7.0.0 || ^8.0.0-0 || ^9.0.0 || ^10.0.0",
  "typescript-eslint@8.76.0": "^8.57.0 || ^9.0.0 || ^10.0.0",
};

/** Whether `version` (x.y.z) is inside an npm range made of ||-joined *, ^a, ^a.b.c or ^a.b.c-0 parts. */
function satisfies(version: string, range: string): boolean {
  const [major, minor, patch] = version.split(".").map(Number);
  return range.split("||").some((part) => {
    const text = part.trim();
    if (text === "*") return true;
    const caret = /^\^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-[\w.]+)?$/.exec(text);
    if (!caret) throw new Error(`unhandled range part: ${text}`);
    const [boundMajor, boundMinor = 0, boundPatch = 0] = caret.slice(1).filter(Boolean).map(Number);
    if (major !== boundMajor) return false;
    return minor > boundMinor || (minor === boundMinor && patch >= boundPatch);
  });
}

describe("frontend.next lint dependencies", () => {
  const next = pins("frontend.next");

  it("uses no package whose eslint peer stops before ESLint 10", () => {
    for (const name of ["eslint-config-next", "eslint-plugin-react", "eslint-plugin-import", "eslint-plugin-jsx-a11y"]) {
      expect(next, name).not.toHaveProperty(name);
    }
    expect(next["@next/eslint-plugin-next"]).toBe(next.next);
  });

  it("pins lint packages whose eslint peer accepts the pinned ESLint", () => {
    const lintPackages = Object.keys(next).filter((name) => /eslint/.test(name) && name !== "eslint");
    expect(lintPackages.map((name) => `${name}@${next[name]}`).sort()).toEqual(Object.keys(ESLINT_PEERS).sort());
    for (const [pinned, range] of Object.entries(ESLINT_PEERS)) {
      expect(satisfies(next.eslint, range), `${pinned} accepts eslint ${range}`).toBe(true);
    }
  });

  it("shares the ESLint major with the backends a full-stack workspace installs beside it", () => {
    const major = (version: string) => version.split(".")[0];
    for (const module of ["server.express", "serverless.convex", "frontend.vite"]) {
      expect(major(pins(module).eslint), module).toBe(major(next.eslint));
      expect(pins(module)["@eslint/js"], module).toBe(next["@eslint/js"]);
    }
  });

  it("reads peer ranges as npm does for the forms they use", () => {
    expect(satisfies("10.17.0", "^8.57.0 || ^9.0.0 || ^10.0.0")).toBe(true);
    expect(satisfies("10.17.0", "^3 || ^4 || ^5 || ^6 || ^7 || ^8 || ^9.7")).toBe(false);
    expect(satisfies("9.6.0", "^9.7")).toBe(false);
  });
});
