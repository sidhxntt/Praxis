/**
 * What an adopted project had, in its record. Each platform has its own form
 * (AdoptedOn), so ask for the one you mean.
 */
import { FEATURE_NAME } from "./record";
import { AdoptedConvex, AdoptedSupabase, ArchitectureRecord, ConvexArchitectureRecord } from "./types";

/** What an adopted Supabase project had; undefined for every other project. */
export const adoptedSupabase = (record: ArchitectureRecord): AdoptedSupabase | undefined =>
  record.architecture === "serverless" && record.platform === "supabase" ? record.adopted : undefined;

/** What an adopted Convex project had; undefined for every other project. */
export const adoptedConvex = (record: ArchitectureRecord): AdoptedConvex | undefined =>
  record.architecture === "serverless" && record.platform === "convex" ? record.adopted : undefined;

/*
 * On Convex a function's path is its file, and clients that are not in the
 * repository call it by that path, so a file that had functions stays where it
 * is: it registers them, and calls the handler.ts of a feature for what they do.
 */

/** The layer of function files from before an adoption that are where Praxis would not put them. */
export const PATHS_LAYER = "paths";

/** The template's example feature, which an adopted project does not get. */
const EXAMPLE = "notes";

/** Convex: this function was there on day one and is still made with the same builder. `file` is relative to the backend's folder. */
export function isAdopted(record: ArchitectureRecord, file: string, name: string, builder: string): boolean {
  return adoptedConvex(record)?.functions[file]?.[name] === builder;
}

/**
 * The record of a Convex project with functions from before its adoption.
 * Their files get a layer of their own, unless they are where Praxis would put
 * them, and a folder that holds nothing else is not a feature.
 */
export async function withAdoptedFunctions(
  record: ConvexArchitectureRecord,
  adopted: AdoptedConvex,
  /** The features the project has. */
  features: readonly string[],
  /** Whether convex/<folder> has a handler.ts. */
  isFeature: (folder: string) => Promise<boolean>,
): Promise<ConvexArchitectureRecord> {
  const { root, internal, exclude, layer } = record.moduleRules;
  const inside = Object.keys(adopted.functions).filter((file) => file.startsWith(`${root}/`)).sort();
  const known = record.layers.filter((item) => item.id !== layer).flatMap((item) => item.paths);
  const paths: string[] = [];
  const folders = new Set<string>();
  for (const file of inside) {
    const parts = file.slice(root.length + 1).split("/");
    if (known.includes(file) || exclude.includes(parts[0])) continue;
    if (parts.length > 1 && !(await isFeature(`${root}/${parts[0]}`))) folders.add(parts[0]);
    if (parts.length !== 2 || !internal.includes(parts[1]) || !FEATURE_NAME.test(parts[0]) || folders.has(parts[0])) paths.push(file);
  }
  const at = record.layers.findIndex((item) => item.id === layer);
  return {
    ...record,
    adopted,
    layers: paths.length === 0 ? record.layers : [
      ...record.layers.slice(0, at),
      {
        id: PATHS_LAYER,
        description: "Function files from before the project adopted Praxis. A function's path is its file, and clients call it by that path, so these stay where they are: each registers its functions and calls the handler.ts of a feature. New functions go in a feature folder.",
        paths,
        mayImport: ["generated", "shared", "schema", `${layer}:public`],
        generators: [],
      },
      ...record.layers.slice(at),
    ],
    moduleRules: { ...record.moduleRules, exclude: [...exclude, ...[...folders].sort()] },
    features: record.features.filter((feature) => !folders.has(feature) && (feature !== EXAMPLE || features.includes(EXAMPLE))),
  };
}
