import { describe, expect, it } from "vitest";
import { OPTIONS } from "../../src/cli/command";
import { formatHelp } from "../../src/cli/help";

describe("formatHelp", () => {
  it("documents every supported command and option", () => {
    const help = formatHelp();

    expect(help).toContain("praxiflow");
    expect(help).toContain("praxiflow create [project-name]");
    expect(help).toContain("--quick");
    expect(help).toContain("--config <file>");
    expect(help).toContain("--no-install");
    expect(help).toContain("praxiflow help");
    expect(help).toContain("praxiflow --help");
    expect(help).toContain("praxiflow -h");
    expect(help).toContain("Next.js");
    expect(help).toContain("Vite (React)");
    expect(help).toContain("Vue");
    expect(help).toContain("Astro");
    expect(help).toContain("Angular (TypeScript only)");
    expect(help).toContain("landing-page templates");
    expect(help).toContain("local visual gallery");
    expect(help).toContain("terminal fallback");
    expect(help).toContain("DESIGN.md");
    expect(help).toContain("AGENTS.md, ARCHITECTURE.md and CLAUDE.md");
    expect(help).toContain("the project is kept");
    expect(help).toContain("source-available, under PolyForm Shield 1.0.0");
  });

  it("names the capabilities that add Kubernetes or Terraform, from the implication graph", () => {
    // Paragraphs are wrapped to 80 columns; compare the text as one line.
    const help = formatHelp().replace(/\n +/g, " ");
    expect(help).toContain("Autoscaling, high-availability and cloud-secrets add Kubernetes.");
    expect(help).toContain("Edge-protection, database-resilience and disaster-recovery add Terraform, which needs --cloud.");
  });

  it("fits an 80-column terminal and leads with examples, then the commands", () => {
    const help = formatHelp();
    for (const line of help.split("\n")) expect(line.length, line).toBeLessThanOrEqual(80);
    // One product (F4): Praxis with its tagline, no Flow or Pro.
    expect(help).toMatch(/^Praxis \d+\.\d+\.\d+: the architecture foundation for agentic development\n/);
    expect(help).not.toMatch(/\b(Flow|Pro)\b/);
    // Examples first (spec 11.2), then the commands, then the options.
    const order = ["Examples:", "Usage:", "Create a project:", "Explore and plan:", "Inside a generated project", "Answer flags"];
    const positions = order.map((heading) => help.indexOf(heading));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    for (const command of ["add <module>", "doctor", "diff", "client <openapi>", "options", "propose"]) {
      expect(help).toContain(`praxiflow ${command}`);
    }
    expect(help).toContain("npx praxiflow my-app --quick");
    expect(help).toContain("praxiflow <command> --help");
  });

  it("starts every command's help with examples", async () => {
    const { formatCommandHelp, HELP_TOPICS } = await import("../../src/cli/help");
    const { formatLifecycleHelp, LIFECYCLE_COMMANDS } = await import("../../src/lifecycle/cli");
    const { formatVerifyHelp } = await import("../../src/verify/cliSpec");
    const { formatCompletionHelp } = await import("../../src/cli/completion");
    const { formatGeneratorHelp } = await import("../../src/generators/cli");
    const { GENERATOR_KINDS } = await import("../../src/generators/types");
    const { COMMAND_NAMES } = await import("../../src/cli/command");
    const helps: Record<string, string> = {
      ...Object.fromEntries(HELP_TOPICS.map((topic) => [topic, formatCommandHelp(topic)])),
      ...Object.fromEntries(LIFECYCLE_COMMANDS.map((command) => [command, formatLifecycleHelp(command)])),
      ...Object.fromEntries(GENERATOR_KINDS.map((kind) => [`add ${kind}`, formatGeneratorHelp(kind)])),
      verify: formatVerifyHelp(),
      completion: formatCompletionHelp(),
      help: formatHelp(),
    };
    for (const command of COMMAND_NAMES) expect(helps[command], `${command} has help`).toBeDefined();
    for (const [command, text] of Object.entries(helps)) {
      if (command === "help") continue;
      expect(text, command).toMatch(/^Examples:\n {2}\S/);
      expect(text, command).toMatch(/\n\nUsage:\n {2}/);
      expect(text, command).not.toMatch(/\b(Flow|Pro)\b|self-hosted/);
    }
  });

  it("lists every option the parser accepts", () => {
    const help = formatHelp();
    for (const option of OPTIONS) {
      for (const name of option.names) expect(help).toContain(name);
    }
    expect(help).toContain("--out <dir>");
    expect(help).toContain("--no-git");
    expect(help).toContain("--version");
    expect(help).toContain("Without a terminal");
  });
});
