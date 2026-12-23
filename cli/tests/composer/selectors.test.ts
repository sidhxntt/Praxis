import { describe, expect, it } from "vitest";
import { selectionContext, selectorFitsStack, selectorMatches, validateSelector } from "../../src/composer/manifest";
import { quickConfig, validateConfig } from "../../src/config/schema";
import { parseConfigV4 } from "../../src/config/v4";

const express = quickConfig("shop");
const django = validateConfig({
  schemaVersion: 3,
  name: "payments",
  projectType: "pro-backend",
  pro: { stack: "python-django", requestedCapabilities: ["sentry"], resolvedCapabilities: ["sentry"] },
});
const convex = parseConfigV4({
  schemaVersion: 4,
  name: "notes",
  shape: "fullstack",
  backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } },
  frontend: { framework: "next", language: "javascript" },
  packageManager: "npm",
});

describe("manifest selectors", () => {
  it("match architecture, stack and platform", () => {
    expect(selectorMatches({ architecture: "server" }, selectionContext(express))).toBe(true);
    expect(selectorMatches({ architecture: "serverless" }, selectionContext(express))).toBe(false);
    expect(selectorMatches({ stack: "express" }, selectionContext(express))).toBe(true);
    expect(selectorMatches({ stack: "django" }, selectionContext(django))).toBe(true);
    expect(selectorMatches({ stack: "gin" }, selectionContext(django))).toBe(false);
    expect(selectorMatches({ platform: "convex" }, selectionContext(convex))).toBe(true);
    expect(selectorMatches({ platform: "supabase" }, selectionContext(convex))).toBe(false);
    expect(selectorMatches({ stack: "express" }, selectionContext(convex))).toBe(false);
  });

  it("read proStack as an alias of stack", () => {
    expect(selectorMatches({ proStack: "python-django" }, selectionContext(django))).toBe(true);
    expect(selectorMatches({ proStack: "go-gin" }, selectionContext(django))).toBe(false);
    expect(selectorMatches({ proStack: "python-django" }, selectionContext(express))).toBe(false);
  });

  it("match language per side: the backend is TypeScript whatever the frontend's language (F1)", () => {
    const javascript = { ...quickConfig("shop"), language: "javascript" as const };
    const context = selectionContext(javascript);
    expect(selectorMatches({ scope: "frontend", language: "javascript" }, context)).toBe(true);
    expect(selectorMatches({ scope: "backend", language: "javascript" }, context)).toBe(false);
    expect(selectorMatches({ scope: "backend", language: "typescript" }, context)).toBe(true);
    // The root scope follows the backend when there is one.
    expect(selectorMatches({ scope: "root", language: "typescript" }, context)).toBe(true);
    const site = { ...javascript, projectType: "frontend" as const, backend: undefined };
    expect(selectorMatches({ scope: "root", language: "javascript" }, selectionContext(site))).toBe(true);
    // Django is neither: 1.x Flow language selectors never apply to it.
    expect(selectorMatches({ scope: "backend", language: "typescript" }, selectionContext(django))).toBe(false);
  });

  it("keep the 1.x rules for the 1.x selectors", () => {
    expect(selectorMatches({ projectType: "pro-backend" }, selectionContext(django))).toBe(true);
    expect(selectorMatches({ projectType: "fullstack" }, selectionContext(express))).toBe(true);
    // capability and cloud apply on every server stack (the language-neutral infrastructure
    // selects by capability on Express too), never on a serverless or frontend-only project.
    expect(selectorMatches({ capability: "sentry" }, selectionContext(django))).toBe(true);
    expect(selectorMatches({ capability: "jwt-auth" }, selectionContext(express))).toBe(true);
    expect(selectorMatches({ capability: "redis-cache" }, selectionContext(express))).toBe(false);
    expect(selectorMatches({ capability: "jwt-auth" }, selectionContext(convex))).toBe(false);
    // cache and database are Express's 1.x answers; mongo and memcached never match.
    expect(selectorMatches({ database: "postgres" }, selectionContext(express))).toBe(true);
    expect(selectorMatches({ database: "mongo" }, selectionContext(express))).toBe(false);
    expect(selectorMatches({ cache: "none" }, selectionContext(express))).toBe(true);
    expect(selectorMatches({ cache: "memcached" }, selectionContext(express))).toBe(false);
    expect(selectorMatches({ database: "postgres" }, selectionContext(django))).toBe(false);
    expect(selectorMatches({ packageManager: "npm" }, selectionContext(django))).toBe(false);
  });

  it("say whether an entry fits the stack once other modules are chosen", () => {
    expect(selectorFitsStack({ cache: "redis" }, selectionContext(express))).toBe(true);
    expect(selectorFitsStack({ capability: "kafka", proStack: "python-django" }, selectionContext(django))).toBe(true);
    expect(selectorFitsStack({ capability: "kafka" }, selectionContext(express))).toBe(true);
    expect(selectorFitsStack({ capability: "kafka" }, selectionContext(convex))).toBe(false);
    expect(selectorFitsStack({ stack: "gin" }, selectionContext(django))).toBe(false);
  });

  it("refuse a selector value no project can have", () => {
    expect(() => validateSelector("server.express", { stack: "djano" as never })).toThrow('server.express: selector stack "djano" is not one of express, django, gin');
    expect(() => validateSelector("x", { platform: "firebase" as never })).toThrow("selector platform");
    expect(() => validateSelector("x", { stack: "gin", proStack: "python-django" })).toThrow("disagree");
    expect(() => validateSelector("x", { stack: "django", proStack: "python-django", architecture: "server" })).not.toThrow();
  });
});
