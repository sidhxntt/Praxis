import { MissingToolsError, PostGenerateError } from "../generator/generate";
import { finishCommand } from "../workflow/summary";
import { displayPath, shellArgument } from "./text";

/**
 * The text a person sees for a failed command: what went wrong and the
 * command that fixes it. Machine-readable output (--json, the MCP server)
 * keeps the error's own message; this adds to it only for people.
 */
export function formatErrorForPeople(
  error: unknown,
  args: readonly string[] = [],
  cwd: string = process.cwd(),
): string {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof PostGenerateError) {
    const detail = error.cause instanceof Error ? error.cause.message : String(error.cause);
    const command = [error.failed.command, ...error.failed.args].join(" ");
    return [
      `"${command}" failed: ${detail}.`,
      `The project was generated and kept in ${displayPath(error.destination, cwd)}. To finish setting it up, run:`,
      `  ${finishCommand(error.destination, [error.failed, ...error.remaining], cwd)}`,
    ].join("\n");
  }
  const hint = hintFor(error, message, args);
  return hint ? `${message}\n${hint}` : message;
}

/** Re-runs the same command line with extra flags: `praxiflow my-app --quick --no-install`. */
export function rerunWith(args: readonly string[], extra: readonly string[]): string {
  const kept = args.filter((arg) => !extra.includes(arg));
  return ["praxiflow", ...kept, ...extra].map(shellArgument).join(" ");
}

function hintFor(error: unknown, message: string, args: readonly string[]): string | undefined {
  if (error instanceof MissingToolsError) {
    return `Or create the project now and run that step later: ${rerunWith(args, error.skipFlags)}`;
  }
  const deploy = /^(\w+) requires a (frontend|backend) project$/.exec(message);
  if (deploy) {
    const [, target, needs] = deploy;
    return `${target} hosts the ${needs}. Remove it from --deploy, or choose a project with a ${needs}: --type fullstack.`;
  }
  if (/^self-hosted authentication requires a database$/.test(message)) {
    return "Choose --database postgres or mongo, or another --auth (clerk, supabase or none).";
  }
  if (/^cloud is required when Terraform is selected/.test(message)) {
    return "Terraform needs a cloud: add --cloud aws, --cloud azure or --cloud gcp.";
  }
  return undefined;
}
