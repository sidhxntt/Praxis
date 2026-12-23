import color from "picocolors";
import { praxisVersion } from "../config/record";
import { revealBanner, terminalBanner } from "../ui/banner";

export const BUILDER_TIP = "inside a project, praxiflow on its own shows the project's status.";

/**
 * The welcome before the interactive builder: the gradient banner, revealed
 * in about 200 ms (any key skips it). It used to be a 2.5 second
 * chalk-animation splash; chalk-animation is ESM-only and crashed the
 * CommonJS build on Node 20 before 20.19, so the banner is a committed string
 * and its gradient plain ANSI. Where decoration is off (NO_COLOR, TERM=dumb,
 * CI) the one plain line is printed instead. It is only called for a person
 * at a terminal.
 */
export async function showWelcome(message: string): Promise<void> {
  const banner = terminalBanner(praxisVersion(), BUILDER_TIP);
  if (banner) {
    await revealBanner(banner, { output: process.stdout });
    return;
  }
  process.stdout.write(`\n${color.bold(color.magenta(message))}\n\n`);
}
