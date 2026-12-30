import type { PraxisConfig } from "../../../config/schema";
import type { Tree, TreeFile } from "../../../lifecycle/tree";
import { composeServed, planFiles, postgresImageOf } from "../../foundation";
import type { FoundationPlan } from "../../stack";
import type { DjangoDetected } from "./detect";
import { MANIFEST, withPackages } from "./manifest";
import { importsOf, Modules, parsePython } from "./python";
import type { DjangoState } from "./state";

/*
 * What stage 2 adds to a Django API: the core package, with Praxis's typed
 * configuration, platform and http layers and its one migration. It is no app
 * of the project until stage 3 puts it in INSTALLED_APPS, so nothing imports
 * it and its migration does not run.
 */

export interface DjangoPlan extends FoundationPlan {
  /** The PostgreSQL image Praxis projects run. */
  postgresImage: string;
}

const RUNTIME = "config/runtime.py";
/**
 * config/runtime.py for an API that is there already. A new project refuses to
 * start while PostgreSQL is away; this one starts and recovers by itself, and
 * a server whose workers fail at their start stops altogether.
 */
export function withoutStartCheck(tree: Tree): Tree {
  const file = tree.get(RUNTIME);
  if (!file) return tree;
  const text = file.contents.toString("utf8")
    .replace("from core.platform.database import Database, check_database\n", "from core.platform.database import check_database\n")
    .replace("    target.lifecycle.register(Database())\n", "    # Without the Database adapter the API starts while PostgreSQL is away, as it always did.\n");
  return new Map([...tree, [RUNTIME, { ...file, contents: Buffer.from(text) }]]);
}

const STAGE_TWO = /^core\/.+\.py$/;
/** Packages Python has itself. */
const STANDARD = new Set("abc argparse asyncio base64 collections contextlib contextvars copy dataclasses datetime decimal enum functools hashlib hmac importlib inspect io ipaddress itertools json logging math os pathlib re secrets signal socket ssl string sys tempfile threading time traceback types typing unittest urllib uuid warnings weakref zlib".split(" "));

export async function planFoundation(root: string, config: PraxisConfig, _detected: DjangoDetected, state: DjangoState, templatesRoot?: string): Promise<DjangoPlan> {
  const tree = await composeServed(config, state, undefined, templatesRoot);
  const modules = new Modules(tree.keys());
  const imports = (file: string, written: TreeFile) => (file.endsWith(".py") ? parsePython(written.contents.toString("utf8")).flatMap(importsOf).map((item) => ({ ...item, target: modules.target(file, item)?.file })) : []);
  const { files, later } = planFiles(root, tree, (file) => (STAGE_TWO.test(file) ? true : file === MANIFEST ? null : false), (file, written) => imports(file, written).flatMap(({ target }) => (target && target !== file ? [target] : [])));
  const packages = new Set([...files].flatMap(([file, written]) => imports(file, written).filter(({ target, module }) => !target && !module.startsWith(".")).map(({ module }) => module.split(".")[0])).filter((name) => !STANDARD.has(name)));
  return { tree, files, later, ...withPackages(root, tree, packages), postgresImage: postgresImageOf(tree) };
}
