import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
 * frontend.next pins eslint to a major every plugin eslint-config-next brings
 * supports, so `npm ls` in a generated project reports no invalid peer.
 * eslint-config-next 16 accepts eslint >= 9, but eslint-plugin-react,
 * eslint-plugin-import and eslint-plugin-jsx-a11y stop at ^9 (checked on
 * 23 December 2026). The peer ranges are read from the repository's own
 * install of eslint-config-next (the website lints with it).
 */

const cliRoot = path.resolve(__dirname, "../..");

/** The package.json Node would load `name` from, starting at `directory` (packages may not export it). */
function packageJsonPath(name: string, directory: string): string {
  for (let current = directory; ; current = path.dirname(current)) {
    const candidate = path.join(current, "node_modules", name, "package.json");
    if (existsSync(candidate)) return candidate;
    if (path.dirname(current) === current) throw new Error(`${name} is not installed above ${directory}`);
  }
}

function manifestPins(): Record<string, string> {
  const manifest = JSON.parse(readFileSync(path.join(cliRoot, "templates/frontend.next/manifest.json"), "utf8")) as {
    packages: Array<{ dependencies?: Record<string, string>; devDependencies?: Record<string, string> }>;
  };
  return Object.assign({}, ...manifest.packages.map((entry) => ({ ...entry.dependencies, ...entry.devDependencies })));
}

/** Whether `version` (x.y.z) is inside an npm range made of ||-joined ^a, ^a.b, ^a.b.c, >=a.b.c or a.b.c parts. */
function satisfies(version: string, range: string): boolean {
  const [major, minor, patch] = version.split(".").map(Number);
  const compare = (other: number[]): number => {
    for (const [index, value] of [major, minor, patch].entries()) {
      const bound = other[index] ?? 0;
      if (value !== bound) return value - bound;
    }
    return 0;
  };
  return range.split("||").some((part) => {
    const text = part.trim();
    if (text === "*") return true;
    const caret = /^\^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-[\w.]+)?$/.exec(text);
    if (caret) {
      const bound = caret.slice(1).filter(Boolean).map(Number);
      return major === bound[0] && compare(bound) >= 0;
    }
    const atLeast = /^>=\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(text);
    if (atLeast) return compare(atLeast.slice(1).filter(Boolean).map(Number)) >= 0;
    if (/^\d+\.\d+\.\d+$/.test(text)) return text === version;
    throw new Error(`unhandled range part: ${text}`);
  });
}

describe("frontend.next lint dependencies", () => {
  const pins = manifestPins();

  it("pairs eslint-config-next with the Next.js release", () => {
    expect(pins["eslint-config-next"]).toBe(pins.next);
  });

  it("pins an eslint every plugin eslint-config-next brings accepts", () => {
    const configPackage = packageJsonPath("eslint-config-next", path.join(cliRoot, "..", "web"));
    const config = JSON.parse(readFileSync(configPackage, "utf8")) as {
      version: string;
      peerDependencies: Record<string, string>;
      dependencies: Record<string, string>;
    };
    // The installed copy stands for the pinned one only within the same major.
    expect(config.version.split(".")[0]).toBe(pins["eslint-config-next"].split(".")[0]);
    const ranges: Record<string, string> = { "eslint-config-next": config.peerDependencies.eslint };
    for (const dependency of Object.keys(config.dependencies)) {
      const manifest = JSON.parse(readFileSync(packageJsonPath(dependency, path.dirname(configPackage)), "utf8")) as {
        peerDependencies?: Record<string, string>;
      };
      if (manifest.peerDependencies?.eslint) ranges[dependency] = manifest.peerDependencies.eslint;
    }
    expect(Object.keys(ranges)).toEqual(expect.arrayContaining(["eslint-plugin-react", "eslint-plugin-import", "eslint-plugin-jsx-a11y"]));
    const refused = Object.entries(ranges).filter(([, range]) => !satisfies(pins.eslint, range));
    expect(refused, `eslint ${pins.eslint}`).toEqual([]);
  });

  it("reads peer ranges as npm does for the forms they use", () => {
    expect(satisfies("9.39.5", "^3 || ^4 || ^5 || ^6 || ^7 || ^8 || ^9.7")).toBe(true);
    expect(satisfies("10.17.0", "^3 || ^4 || ^5 || ^6 || ^7 || ^8 || ^9.7")).toBe(false);
    expect(satisfies("9.6.0", "^9.7")).toBe(false);
    expect(satisfies("10.17.0", ">=9.0.0")).toBe(true);
  });
});
