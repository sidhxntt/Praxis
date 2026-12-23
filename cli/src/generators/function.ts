import { generateConvexFunction, generateConvexInternal } from "./convex/generate";
import { loadGeneratorProject } from "./project";
import { GeneratorOptions } from "./shared";
import { GeneratorResult } from "./types";

export interface FunctionOptions extends GeneratorOptions {
  /** --auth: user, webhook, public or operator (the function's @praxis:auth marker). */
  auth?: string;
  /** --kind: query, mutation or action (user), http (webhook, public, operator). */
  kind?: string;
}

/**
 * `praxiflow add function <feature> <name> --auth <mode> [--kind <kind>]`:
 * Convex only (patterns 3.9); loadGeneratorProject refuses it elsewhere.
 */
export async function generateFunction(feature: string, name: string, options: FunctionOptions = {}): Promise<GeneratorResult> {
  const project = await loadGeneratorProject(options.cwd ?? process.cwd(), "function");
  return generateConvexFunction(project, feature, name, options);
}

/** `praxiflow add internal <feature> <name>`: Convex only (the mirror of Supabase's add rpc). */
export async function generateInternal(feature: string, name: string, options: GeneratorOptions = {}): Promise<GeneratorResult> {
  const project = await loadGeneratorProject(options.cwd ?? process.cwd(), "internal");
  return generateConvexInternal(project, feature, name, options);
}
