import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatErrorForPeople, rerunWith } from "../../src/cli/errorHints";
import { commandSuggestion } from "../../src/cli/command";
import { describeError } from "../../src/cli/output";
import { nearestValue } from "../../src/config/suggest";
import { allowedValues } from "../../src/cli/catalog";
import { MissingToolsError, PostGenerateError, ProjectCommand } from "../../src/generator/generate";

const install: ProjectCommand = { command: "npm", args: ["install"], purpose: "to install dependencies", skipFlag: "--no-install" };
const gitInit: ProjectCommand = { command: "git", args: ["init"], purpose: "to initialize the Git repository", skipFlag: "--no-git" };

describe("errors for people", () => {
  const cwd = path.resolve("/work");

  it("say which setup command failed, that the project was kept, and how to finish, from the current folder", () => {
    const error = new PostGenerateError(path.join(cwd, "shop"), install, [gitInit], new Error("npm exited with code 1"));
    expect(formatErrorForPeople(error, [], cwd)).toBe([
      '"npm install" failed: npm exited with code 1.',
      "The project was generated and kept in shop. To finish setting it up, run:",
      "  cd shop && npm install && git init",
    ].join("\n"));
    // --json keeps the error's own message.
    expect(describeError(error).message).toContain(`The project was generated at ${path.join(cwd, "shop")}`);
  });

  it("offer the same command with the skip flag when a tool is missing", () => {
    const error = new MissingToolsError("Nothing was generated because required tools are missing from PATH:\n  - pnpm ...", [install]);
    expect(error.skipFlags).toEqual(["--no-install"]);
    expect(formatErrorForPeople(error, ["shop", "--quick", "--pm", "pnpm"], cwd)).toContain(
      "Or create the project now and run that step later: praxiflow shop --quick --pm pnpm --no-install",
    );
    expect(describeError(error).code).toBe("missing_tools");
    expect(rerunWith(["a booking app", "--no-git"], ["--no-git", "--no-install"])).toBe("praxiflow 'a booking app' --no-git --no-install");
  });

  it("explain combination rules with the flag that fixes them", () => {
    expect(formatErrorForPeople(new Error("railway requires a backend project"))).toBe(
      "railway requires a backend project\nrailway hosts the backend. Remove it from --deploy, or choose a project with a backend: --type fullstack.",
    );
    expect(formatErrorForPeople(new Error("netlify requires a frontend project"))).toBe(
      "netlify requires a frontend project\nnetlify hosts the frontend. Remove it from --deploy, or choose a project with a frontend: --type fullstack.",
    );
    expect(formatErrorForPeople(new Error("self-hosted authentication requires a database"))).toContain("--database postgres or mongo");
    expect(formatErrorForPeople(new Error("cloud is required when Terraform is selected. Valid values: aws, azure, gcp")))
      .toContain("add --cloud aws, --cloud azure or --cloud gcp");
    expect(formatErrorForPeople(new Error("something else"))).toBe("something else");
  });
});

describe("did you mean", () => {
  it("catches a mistyped command, but not ordinary project names", () => {
    expect(commandSuggestion("doctr")).toBe("doctor");
    expect(commandSuggestion("optons")).toBe("options");
    expect(commandSuggestion("propse")).toBe("propose");
    expect(commandSuggestion("clint")).toBe("client");
    for (const name of [undefined, "app", "api", "add", "doctor", "clients", "diffy", "my-shop", "orders", "docs"]) {
      expect(commandSuggestion(name), String(name)).toBeUndefined();
    }
  });

  it("suggests a value that a shortened word names alone", () => {
    expect(nearestValue("front", allowedValues("type"))).toBe("frontend");
    expect(nearestValue("redis", allowedValues("capabilities"))).toBe("redis-cache");
    expect(nearestValue("auth", allowedValues("capabilities"))).toBeUndefined();
    expect(nearestValue("sqlite", allowedValues("database"))).toBeUndefined();
    expect(nearestValue("postgresql", allowedValues("database"))).toBe("postgres");
    expect(allowedValues("deploy")).toEqual(["vercel", "netlify", "railway", "render", "docker", "none"]);
    expect(nearestValue("netlfy", allowedValues("deploy"))).toBe("netlify");
    expect(nearestValue("netl", allowedValues("deploy"))).toBe("netlify");
  });
});
