import { describe, expect, it } from "vitest";
import { answersToConfig, answersToRecord, hasNodeParts, needsCloud } from "../../src/workflow/answers";

describe("builder answers to configuration", () => {
  it("only the questions that apply contribute", () => {
    // A frontend-only project keeps its backend answers (from before a change) out of the record.
    expect(answersToRecord({
      name: "site",
      shape: "frontend",
      architecture: "server",
      stack: "gin",
      auth: "jwt",
      backendDeploy: ["docker"],
      framework: "vue",
      language: "javascript",
      design: "omni",
      frontendDeploy: ["netlify"],
      packageManager: "pnpm",
    })).toEqual({
      schemaVersion: 4,
      name: "site",
      shape: "frontend",
      frontend: {
        framework: "vue",
        language: "javascript",
        styling: "tailwind-shadcn",
        // A hero applies to Next.js and Vite only; Vue gets the starter page.
        ui: { mode: "starter" },
        deployment: ["netlify"],
      },
      packageManager: "pnpm",
      installDependencies: false,
      initializeGit: false,
    });
  });

  it("a Django backend on its own has no package manager; Terraform takes the cloud", () => {
    const answers = {
      name: "orders",
      shape: "backend" as const,
      architecture: "server" as const,
      stack: "django" as const,
      auth: "jwt",
      authOptions: ["fine-grained" as const],
      capabilities: ["background-jobs" as const],
      infrastructure: "terraform" as const,
      cloud: "gcp" as const,
      packageManager: "npm" as const,
    };
    expect(hasNodeParts(answers)).toBe(false);
    expect(needsCloud(answers)).toBe(true);
    expect(answersToRecord(answers)).toMatchObject({
      backend: {
        stack: "django",
        auth: { provider: "jwt", social: false, fineGrained: true },
        capabilities: { requested: ["background-jobs"] },
        infrastructure: { kubernetes: false, terraform: "gcp" },
        deployment: [],
      },
    });
    expect(answersToRecord(answers)).not.toHaveProperty("packageManager");
    expect(answersToConfig(answers)).toMatchObject({
      projectType: "pro-backend",
      pro: { stack: "python-django", cloud: "gcp" },
    });
  });

  it("a capability that implies Terraform asks for a cloud even with Compose only", () => {
    expect(needsCloud({ shape: "backend", architecture: "server", stack: "gin", capabilities: ["edge-protection"], infrastructure: "compose" })).toBe(true);
    expect(needsCloud({ shape: "backend", architecture: "server", stack: "gin", capabilities: ["autoscaling"], infrastructure: "compose" })).toBe(false);
  });

  it("install and Git follow the answers, and the flags that turned them off", () => {
    const base = { name: "shop", shape: "frontend" as const, framework: "next" as const, packageManager: "npm" as const };
    expect(answersToRecord({ ...base, install: false, git: true }, { installDependencies: true, initializeGit: true }))
      .toMatchObject({ installDependencies: false, initializeGit: true });
    // Not asked: the flags decide.
    expect(answersToRecord(base, { installDependencies: true, initializeGit: false }))
      .toMatchObject({ installDependencies: true, initializeGit: false });
  });
});
