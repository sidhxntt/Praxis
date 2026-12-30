import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/*
 * The two files of convex/_generated/ that depend on the project's own code,
 * rendered the way `npx convex codegen` (convex 1.52.0) writes them:
 *
 *   api.d.ts     one `import type` and one ApiFromModules entry per function
 *                module (every .ts/.js file under convex/ except _generated/,
 *                a component's own folder, files called schema and files whose
 *                name has more than one dot)
 *   server.d.ts  the Env type, from the variables convex/convex.config.ts declares
 *
 * Convex's own codegen needs a deployment (a local backend at least), so
 * Praxis renders these offline: when it composes a project (capabilities add
 * modules and variables), when a generator adds a module, and in `verify`'s
 * staleness check. The runtime phase of `verify` still pushes to a real local
 * backend and compares what Convex writes with what the project has.
 * api.js, server.js and dataModel.d.ts do not depend on the project's files.
 */

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];

/** Function module paths (no extension, POSIX), sorted as Convex sorts them. */
export function convexModulePaths(files: readonly string[]): string[] {
  const modules: string[] = [];
  const all = files.map((file) => file.split(path.sep).join("/"));
  // A component has its own API.
  const components = all.filter((file) => file.endsWith("/convex.config.ts")).map((file) => file.slice(0, -"convex.config.ts".length));
  for (const posix of all) {
    if (posix.startsWith("_generated/") || posix.includes(" ") || components.some((folder) => posix.startsWith(folder))) continue;
    const name = posix.split("/").pop() ?? "";
    const extension = SOURCE_EXTENSIONS.find((item) => name.endsWith(item));
    if (!extension) continue;
    // Convex skips files with more than one dot (tests, *.config.ts, *.d.ts).
    if ((name.match(/\./g) ?? []).length !== 1) continue;
    const modulePath = posix.slice(0, -extension.length);
    // At any depth: a schema may be put together from several.
    if (/(^|\/)schema\.[jt]s$/.test(posix)) continue;
    if (posix.split("/").some((segment) => segment.startsWith("."))) continue;
    modules.push(modulePath);
  }
  return [...new Set(modules)].sort();
}

function identifier(modulePath: string): string {
  return modulePath.replace(/[^A-Za-z0-9_$]/g, "_");
}

function key(modulePath: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(modulePath) ? modulePath : JSON.stringify(modulePath);
}

/** What api.d.ts says about the components of convex.config.ts. Convex reads them from their packages, so what it wrote is kept. */
const COMPONENTS = /^export declare const components: \{[\s\S]*$/m;
const NO_COMPONENTS = "export declare const components: {};\n";

export function renderConvexApi(modulePaths: readonly string[], components: string = NO_COMPONENTS): string {
  const imports = modulePaths.map((item) => `import type * as ${identifier(item)} from "../${item}.js";`).join("\n");
  const entries = modulePaths.map((item) => `  ${key(item)}: typeof ${identifier(item)};`).join("\n");
  return `/* eslint-disable */
/**
 * Generated \`api\` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run \`npx convex dev\`.
 * @module
 */

${imports}${imports ? "\n\n" : ""}import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
${entries}${entries ? "\n" : ""}}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * \`\`\`js
 * const myFunctionReference = api.myModule.myFunction;
 * \`\`\`
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * \`\`\`js
 * const myFunctionReference = internal.myModule.myFunction;
 * \`\`\`
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

${components}`;
}

export class ConvexCodegenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConvexCodegenError";
  }
}

/** One declared variable and its TypeScript type, as the Env type spells it. */
export interface DeclaredEnv {
  name: string;
  type: string;
}

/** Splits `a, b(c, d), e` at top-level commas. */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = "";
  for (const character of text) {
    if (quote) {
      current += character;
      if (character === quote) quote = null;
      continue;
    }
    if (character === "\"" || character === "'") quote = character;
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    if (character === "," && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = "";
      continue;
    }
    current += character;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function validatorType(expression: string, name: string): string {
  const text = expression.trim();
  const call = /^v\.(\w+)\(([\s\S]*)\)$/.exec(text);
  if (!call) throw new ConvexCodegenError(`convex/convex.config.ts: ${name} is declared as ${text}, which Praxis cannot read; use v.string(), v.literal(), v.union() or v.optional().`);
  const [, kind, inner] = call;
  // Prettier wraps a long validator over several lines with a trailing comma
  // (`v.optional(\n  v.union(...),\n)`), so arguments are split at top-level commas.
  const single = (): string => {
    const parts = splitTopLevel(inner);
    if (parts.length !== 1) throw new ConvexCodegenError(`convex/convex.config.ts: ${name} passes v.${kind}() ${parts.length} arguments, which Praxis cannot read; it takes one.`);
    return parts[0];
  };
  switch (kind) {
    case "string":
      return "string";
    case "literal":
      return single();
    case "union":
      return splitTopLevel(inner).map((part) => validatorType(part, name)).join(" | ");
    case "optional":
      return `${validatorType(single(), name)} | undefined`;
    default:
      throw new ConvexCodegenError(`convex/convex.config.ts: ${name} uses v.${kind}(), which Praxis cannot read; environment variables are strings (v.string(), v.literal(), v.union(), v.optional()).`);
  }
}

/** The variables convex.config.ts declares in defineApp({ env: { ... } }). */
export function declaredEnv(configSource: string): DeclaredEnv[] {
  const code = configSource.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
  const start = /\benv\s*:\s*\{/.exec(code);
  if (!start) return [];
  let depth = 0;
  let end = -1;
  for (let index = start.index + start[0].length - 1; index < code.length; index += 1) {
    if (code[index] === "{") depth += 1;
    if (code[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        end = index;
        break;
      }
    }
  }
  if (end < 0) throw new ConvexCodegenError("convex/convex.config.ts: the env object is not closed.");
  const body = code.slice(start.index + start[0].length, end);
  return splitTopLevel(body).map((entry) => {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([\s\S]+)$/.exec(entry.trim());
    if (!match) throw new ConvexCodegenError(`convex/convex.config.ts: cannot read the env entry "${entry.trim()}".`);
    return { name: match[1], type: validatorType(match[2], match[1]) };
  }).sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
}

const ENV_TYPE = /type Env = \{\n[\s\S]*?\n\};/;

/** server.d.ts with its Env type rewritten for these variables. */
export function renderConvexServerTypes(currentServerTypes: string, env: readonly DeclaredEnv[]): string {
  if (!ENV_TYPE.test(currentServerTypes)) {
    // Convex before 1.44 writes no Env type while convex.config.ts declares no variable.
    if (env.length === 0) return currentServerTypes;
    throw new ConvexCodegenError("convex/_generated/server.d.ts has no Env type; regenerate it with npx convex codegen.");
  }
  // Nor does it list the two that every deployment has.
  const platform = /^ {2}readonly CONVEX_CLOUD_URL: string;$/m.test(currentServerTypes);
  const lines = [
    ...(platform ? ["  readonly CONVEX_CLOUD_URL: string;", "  readonly CONVEX_SITE_URL: string;"] : []),
    ...env.map((item) => `  readonly ${item.name}: ${item.type};`),
  ];
  return currentServerTypes.replace(ENV_TYPE, `type Env = {\n${lines.join("\n")}\n};`);
}

/** Every file under a folder, relative and POSIX, sorted. */
async function listFiles(directory: string, prefix = ""): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const files: string[] = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...(await listFiles(path.join(directory, entry.name), relative)));
    else if (entry.isFile()) files.push(relative);
  }
  return files.sort();
}

export interface ConvexGeneratedFiles {
  "convex/_generated/api.d.ts": string;
  "convex/_generated/server.d.ts": string;
}

/**
 * What api.d.ts and server.d.ts should be for the convex/ folder under
 * `root`, given the files a generator is about to write (`pending`, project
 * paths to contents, which win over the disk).
 */
export async function expectedConvexGenerated(
  root: string,
  pending: Readonly<Record<string, string | undefined>> = {},
): Promise<ConvexGeneratedFiles> {
  const convexDir = path.join(root, "convex");
  const onDisk = await listFiles(convexDir);
  const fromPending = Object.keys(pending)
    .filter((file) => file.startsWith("convex/") && pending[file] !== undefined)
    .map((file) => file.slice("convex/".length));
  const modules = convexModulePaths([...onDisk, ...fromPending]);
  const read = async (file: string): Promise<string> =>
    pending[file] ?? (await readFile(path.join(root, ...file.split("/")), "utf8"));
  let configSource = "";
  try {
    configSource = await read("convex/convex.config.ts");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const server = await read("convex/_generated/server.d.ts");
  const api = await read("convex/_generated/api.d.ts").catch(() => "");
  return {
    "convex/_generated/api.d.ts": renderConvexApi(modules, COMPONENTS.exec(api)?.[0]),
    "convex/_generated/server.d.ts": renderConvexServerTypes(server, declaredEnv(configSource)),
  };
}

/** Rewrites the two project-dependent _generated files in place (the composer's staging folder). */
export async function writeConvexGenerated(root: string): Promise<void> {
  const files = await expectedConvexGenerated(root);
  for (const [file, contents] of Object.entries(files)) {
    await writeFile(path.join(root, ...file.split("/")), contents);
  }
}
