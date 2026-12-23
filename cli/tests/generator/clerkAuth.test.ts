import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../../templates/auth.clerk");
const manifest = JSON.parse(readFileSync(path.join(root, "manifest.json"), "utf8")) as {
  patches: Array<{ scope: string; file: string; find: string; replace: string }>;
};

describe("auth.clerk backend (server.express layout)", () => {
  const middleware = readFileSync(path.join(root, "files/express/src/http/middleware/auth.ts"), "utf8");

  it("wraps clerkMiddleware so a malformed or forged token is a 401, not a 500", () => {
    expect(middleware).toContain("error instanceof SyntaxError");
    expect(middleware).toContain(".catch(done)");
    expect(middleware).toMatch(/isTokenError\(error\) \? unauthorized\(\) : error/);
    expect(middleware).toContain("new UnauthorizedError(");
  });

  it("passes both keys from the typed config, never reading process.env", () => {
    expect(middleware).toContain("clerkMiddleware({ secretKey: config.secretKey, publishableKey: config.publishableKey })");
    expect(middleware).not.toContain("process.env");
    const config = manifest.patches.filter((patch) => patch.file === "src/config/index.ts").map((patch) => patch.replace).join("\n");
    expect(config).toContain("CLERK_SECRET_KEY");
    expect(config).toContain("CLERK_PUBLISHABLE_KEY");
  });

  it("mounts the auth module at the router's anchor; the composition root only wires identify before Idempotency-Key", () => {
    const router = manifest.patches.filter((patch) => patch.file === "src/http/router.ts").map((patch) => patch.replace).join("\n");
    expect(router).toContain("router.use(createAuthRouter(deps));");
    const server = manifest.patches.filter((patch) => patch.file.startsWith("src/server."));
    expect(server.map((patch) => patch.find)).toEqual(["// @praxis:imports", "    idempotency: idempotencyStore,\n"]);
    expect(server.map((patch) => patch.replace).join("\n")).toContain("authenticate: identify(config.auth),");
    expect(server.map((patch) => patch.replace).join("\n")).not.toContain("createAuthRouter");
  });

  it("keeps key-shaped test values out of the file, so secret scanners do not flag it", () => {
    const testEnv = manifest.patches.find((patch) => patch.file === "test/support/env.ts")!.replace;
    expect(testEnv).not.toMatch(/sk_(test|live)_[A-Za-z0-9]/);
    expect(testEnv).not.toMatch(/pk_(test|live)_[A-Za-z0-9]/);
  });
});

describe("auth.clerk on Next.js (Clerk Core 3)", () => {
  const packages = (JSON.parse(readFileSync(path.join(root, "manifest.json"), "utf8")) as {
    packages: Array<{ framework?: string; dependencies?: Record<string, string> }>;
  }).packages.filter((entry) => entry.framework === "next");
  const read = (file: string) => readFileSync(path.join(root, "files", file), "utf8");

  it("pins @clerk/nextjs 7 (Core 3) on every backend that pairs with Next.js", () => {
    expect(packages.length).toBe(3);
    for (const entry of packages) expect(entry.dependencies?.["@clerk/nextjs"]).toMatch(/^7\.\d+\.\d+$/);
  });

  it("runs clerkMiddleware from proxy.ts (Next.js 16) in every Next.js variant, deciding nothing", () => {
    for (const file of ["next-typescript/proxy.ts", "next-javascript/proxy.js", "convex-next-typescript/proxy.ts", "convex-next-javascript/proxy.js"]) {
      const proxy = read(file);
      expect(proxy, file).toContain("export default clerkMiddleware();");
      expect(proxy, file).toContain('"/(api|trpc)(.*)"');
      expect(proxy, file).not.toContain("createRouteMatcher");
    }
  });

  it("renders the protected page with <Show>, which replaces SignedIn and SignedOut", () => {
    for (const file of ["next-typescript/app/protected/page.tsx", "next-javascript/app/protected/page.jsx"]) {
      const page = read(file);
      expect(page, file).toContain('<Show when="signed-in" fallback={<SignInButton />}>');
      expect(page, file).toContain("<Suspense>");
      expect(page, file).not.toMatch(/SignedIn|SignedOut/);
    }
  });
});
