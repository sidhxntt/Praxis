import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
 * frontend.next and frontend.vite lint on ESLint 10 with packages whose eslint peer accepts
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
  // The ESLint 10 successors of eslint-plugin-react, -import and -jsx-a11y.
  "@eslint-react/eslint-plugin@5.30.8": "*",
  "@eslint/js@10.0.1": "^10.0.0",
  "@next/eslint-plugin-next@16.5.2": "*",
  "eslint-plugin-import-x@4.19.0": "^8.57.0 || ^9.0.0 || ^10.0.0",
  "eslint-plugin-jsx-a11y-x@0.2.1": "^9.0.0 || ^10.0.0",
  "eslint-plugin-react-hooks@7.1.1": "^3.0.0 || ^4.0.0 || ^5.0.0 || ^6.0.0 || ^7.0.0 || ^8.0.0-0 || ^9.0.0 || ^10.0.0",
  "eslint-plugin-react-refresh@0.5.8": "^9 || ^10",
  "typescript-eslint@8.75.0": "^8.57.0 || ^9.0.0 || ^10.0.0",
  "typescript-eslint@8.76.0": "^8.57.0 || ^9.0.0 || ^10.0.0",
};

/** The React lint packages both React frontends (Next.js and Vite) run. */
const REACT_LINT = ["@eslint-react/eslint-plugin", "eslint-plugin-import-x", "eslint-plugin-jsx-a11y-x", "eslint-plugin-react-hooks"];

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

  it.each(["frontend.next", "frontend.vite"])("%s pins lint packages whose eslint peer accepts its pinned ESLint", (module) => {
    const packages = pins(module);
    const lintPackages = Object.keys(packages).filter((name) => /eslint/.test(name) && name !== "eslint");
    for (const name of lintPackages) {
      const range = ESLINT_PEERS[`${name}@${packages[name]}`];
      expect(range, `${name}@${packages[name]} has a recorded eslint peer range`).toBeDefined();
      expect(satisfies(packages.eslint, range), `${name}@${packages[name]} accepts eslint ${packages.eslint}`).toBe(true);
    }
  });

  it.each(["frontend.next", "frontend.vite"])("%s runs React, import and accessibility rules (eslint-config-next's set) on ESLint 10", (module) => {
    const packages = pins(module);
    for (const name of REACT_LINT) expect(packages, `${module} ${name}`).toHaveProperty(name);
    for (const language of ["typescript", "javascript"]) {
      const directory = path.join(templates, module, "files", language);
      const config = readFileSync(path.join(directory, module === "frontend.next" ? "eslint.config.mjs" : "eslint.config.js"), "utf8");
      for (const name of ["@eslint-react/eslint-plugin", "eslint-plugin-import-x", "eslint-plugin-jsx-a11y-x"]) {
        expect(config, `${module} ${language} imports ${name}`).toContain(`from "${name}"`);
      }
      expect(config).toContain('"import-x/no-anonymous-default-export": "warn"');
      expect(config).toContain('"jsx-a11y-x/alt-text"');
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
