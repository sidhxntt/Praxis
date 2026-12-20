import color from "picocolors";

/**
 * The welcome line shown before the interactive builder. It used to be a
 * 2.5 second chalk-animation splash; chalk-animation is ESM-only and crashed
 * the CommonJS build on Node 20 before 20.19, so this prints at once with
 * picocolors (which also honours NO_COLOR) and is only called for a person at
 * a terminal.
 */
export async function showWelcome(message: string): Promise<void> {
  process.stdout.write(`\n${color.bold(color.magenta(message))}\n\n`);
}
