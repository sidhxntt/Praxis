import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PraxisConfig } from "../../../config/schema";
import { generatorClock, nextMigrationTimestamp } from "../../../generators/prisma";
import type { Tree } from "../../../lifecycle/tree";
import { ApiShape, composeServed, planFiles, postgresImageOf } from "../../foundation";
import { localImports, packageImports, withPackages } from "../../node";
import type { FoundationPlan } from "../../stack";
import type { ExpressDetected } from "./detect";

/*
 * What stage 2 adds to an Express backend: the config, platform and http
 * layers, the OpenAPI file and one migration, which nothing runs yet.
 */

export interface ExpressPlan extends FoundationPlan {
  /** What prisma/schema.prisma needs, as text to add. */
  schema: string;
  /** The PostgreSQL image Praxis projects run. */
  postgresImage: string;
}

const STAGE_TWO = /^src\/(?:config|platform|http)\/.+\.ts$|^openapi\/openapi\.yaml$/;
/** Mounts the feature modules, so it belongs with the composition root. */
const ROUTER = "src/http/router.ts";
export const MIGRATION = /^prisma\/migrations\/\d+_(\w+)\/migration\.sql$/;

export const planFoundation = async (root: string, config: PraxisConfig, detected: Pick<ExpressDetected, "migrations">, shape: ApiShape, templatesRoot?: string): Promise<ExpressPlan> =>
  planExpress(root, await composeServed(config, shape, undefined, templatesRoot), detected);

/** The same from a composed tree. `target`: the folder the files go to, when it is not the one with package.json and prisma/. */
export function planExpress(root: string, tree: Tree, detected: Pick<ExpressDetected, "migrations">, target = root): ExpressPlan {
  const { files, later } = planFiles(target, tree, (file) => {
    const migration = MIGRATION.exec(file);
    if (migration) {
      // After every migration the project has, whatever today's date is.
      const existing = detected.migrations.map((name) => `${/^\d{14}/.exec(name)?.[0] ?? "00000000000000"}_x`);
      return `prisma/migrations/${nextMigrationTimestamp(existing, generatorClock())}_${migration[1]}/migration.sql`;
    }
    if (STAGE_TWO.test(file) && file !== ROUTER) return true;
    return file === "package.json" || file === "prisma/schema.prisma" || file.startsWith("prisma/migrations/") ? null : false;
  }, (file, written) => localImports(file, written).filter((target) => !target.startsWith("src/generated/")));

  const packages = new Set([...files].flatMap(([file, written]) => (file.endsWith(".ts") ? packageImports(written) : [])));
  if (packages.has("@prisma/adapter-pg")) packages.add("@prisma/client");
  return { tree, files, later, ...withPackages(root, tree, packages), schema: schemaAdditions(root, tree), postgresImage: postgresImageOf(tree) };
}

/** The generator and the model Praxis's database code needs, unless the schema has them. */
function schemaAdditions(root: string, tree: Tree): string {
  const template = tree.get("prisma/schema.prisma")!.contents.toString("utf8");
  const file = path.join(root, "prisma/schema.prisma");
  const ours = existsSync(file) ? readFileSync(file, "utf8") : "";
  const generator = /^generator client \{[\s\S]*?^\}/m.exec(template)?.[0];
  const model = /^(?:\/\/\/.*\n)*model IdempotencyKey \{[\s\S]*?^\}/m.exec(template)?.[0];
  if (!generator || !model) throw new Error("The Express template's prisma/schema.prisma no longer has the generator and model praxiflow adopt quotes.");
  const generated = /provider\s*=\s*"prisma-client"/.test(ours) && /output\s*=\s*"\.\.\/src\/generated\/prisma"/.test(ours);
  return [...(generated ? [] : [generator.replace("generator client", "generator praxis")]), model].join("\n\n");
}
