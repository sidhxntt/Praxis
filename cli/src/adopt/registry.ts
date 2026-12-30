import type { AdoptStack, ConfigLike, StackEntry } from "./stack";
import * as entries from "./stacks";

/*
 * The stacks this version can adopt, and what every command says about them.
 * The command line, the help and the output schemas load this, so a stack's
 * code is loaded only when a repository is read.
 */

/** In the order they are asked. */
export const STACKS: readonly StackEntry[] = Object.values(entries).sort((left, right) => left.priority - right.priority || (left.id < right.id ? -1 : 1));

/** "Express", "Django and Express", "Django, Express or Gin". */
export function adoptable(joiner: "and" | "or"): string {
  const names = [...new Set(STACKS.map((entry) => entry.name))].sort();
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} ${joiner} ${names[names.length - 1]}`;
}

/** For the help: what a repository needs, with what each of them does. */
export const adoptionNeeds = (all: string): string => (STACKS.length === 1 ? `${STACKS[0].needs}, ${all}` : [all, ...STACKS.map((entry) => `for ${entry.name}, ${entry.needs}`)].join("; "));

/** The stack of an adoption, from its configuration. Undefined when that describes none of them. */
export const entryFor = (config: ConfigLike | null | undefined): StackEntry | undefined => (config && typeof config === "object" ? STACKS.find((entry) => entry.adopts(config)) : undefined);

/** The same with its code. Only for a configuration that was read with readState, which makes sure there is one. */
export async function stackFor(config: ConfigLike): Promise<AdoptStack> {
  const entry = entryFor(config);
  if (!entry) throw new Error(`The configuration describes no stack praxiflow adopt knows (${adoptable("and")}).`);
  return entry.load();
}
