import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../../templates/auth.clerk");
const manifest = JSON.parse(readFileSync(path.join(root, "manifest.json"), "utf8"));

describe("auth.clerk backend", () => {
  it("mounts the wrapped Clerk middleware, not the bare one", () => {
    const patches = manifest.patches.filter((patch: { file: string }) => patch.file.startsWith("src/server."));
    const text = patches.map((patch: { replace: string }) => patch.replace).join("\n");
    expect(text).toContain("app.use(clerkAuth);");
    expect(text).not.toContain("clerkMiddleware()");
  });

  for (const file of ["files/typescript/src/auth/require-auth.ts", "files/javascript/src/auth/require-auth.js"]) {
    it(`answers 401 for malformed tokens in ${file}`, () => {
      const source = readFileSync(path.join(root, file), "utf8");
      expect(source).toContain("export function clerkAuth");
      expect(source).toContain("error instanceof SyntaxError");
      expect(source).toMatch(/status\(401\)/);
      expect(source).toContain(".catch(done)");
    });
  }
});
