import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { findExecutable } from "../../generator/environment";
import { freePorts, portSettings, rewriteConfigToml } from "../../verify/supabase";
import { configTomlEnv, withoutUnreachableIssuers } from "../../verify/supabaseProbes";

const run = promisify(execFile);

/**
 * What the Supabase generators run outside the project: `supabase gen types`
 * for the migrations as they are after the generator wrote them, on a
 * throwaway local database. Tests replace it.
 */
export interface SupabaseTools {
  /** The TypeScript `supabase gen types --lang typescript --schema public` prints. */
  generateTypes(projectRoot: string, projectName: string): Promise<string>;
}

/** Everything but the database and the services whose schemas migrations may touch (Auth, Storage, Realtime). */
export const TYPES_EXCLUDED_SERVICES = [
  "studio", "imgproxy", "logflare", "vector", "supavisor", "mailpit", "kong", "postgrest", "postgres-meta", "edge-runtime",
];

/** Why the types cannot be regenerated here, or undefined when they can. */
export function typesToolsMissing(projectRoot: string): string | undefined {
  const local = existsSync(path.join(projectRoot, "node_modules", ".bin", "supabase"));
  if (!local && !findExecutable("supabase")) return "the Supabase CLI is not installed (install the project's dependencies: it pins supabase)";
  if (!findExecutable("docker")) return "Docker is not installed";
  return undefined;
}

/** The TypeScript of `supabase gen types` output: from the first export to the closing `} as const`. */
export function typesFromOutput(output: string): string {
  const start = output.search(/^export (?:type|const|interface)\b/m);
  const text = start < 0 ? output : output.slice(start);
  const end = text.lastIndexOf("} as const");
  return end >= 0 ? `${text.slice(0, end + "} as const".length)}\n` : text;
}

export const defaultSupabaseTools: SupabaseTools = {
  async generateTypes(projectRoot, projectName) {
    const binary = existsSync(path.join(projectRoot, "node_modules", ".bin", "supabase"))
      ? path.join(projectRoot, "node_modules", ".bin", "supabase")
      : "supabase";
    const workdir = mkdtempSync(path.join(os.tmpdir(), "praxis-gen-supabase-"));
    cpSync(path.join(projectRoot, "supabase"), path.join(workdir, "supabase"), {
      recursive: true,
      filter: (file) => ![".temp", ".branches"].includes(path.basename(file)) && !/^\.env\..*\.local$/.test(path.basename(file)),
    });
    const configFile = path.join(workdir, "supabase", "config.toml");
    const toml = readFileSync(configFile, "utf8");
    const slug = projectName.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+|[-_]+$/g, "") || "project";
    const projectId = `praxis-gen-${slug}`.slice(0, 60);
    writeFileSync(configFile, rewriteConfigToml(withoutUnreachableIssuers(toml, process.env), projectId, await freePorts(portSettings(toml))).text);
    const options = { cwd: projectRoot, maxBuffer: 32 * 1024 * 1024, env: { ...configTomlEnv(toml), ...process.env, NO_COLOR: "1", DO_NOT_TRACK: "1" } };
    const supabase = (args: string[], timeout: number) => run(binary, [...args, "--workdir", workdir], { ...options, timeout });
    try {
      await supabase(["start", "-x", TYPES_EXCLUDED_SERVICES.join(",")], 15 * 60 * 1000);
      const { stdout } = await supabase(["gen", "types", "--lang", "typescript", "--schema", "public"], 5 * 60 * 1000);
      return typesFromOutput(stdout);
    } catch (error) {
      const detail = error as { stderr?: string; message?: string };
      throw new Error((detail.stderr?.trim().split("\n").slice(-8).join("\n")) || detail.message || String(error));
    } finally {
      await supabase(["stop", "--no-backup"], 5 * 60 * 1000).catch(() => undefined);
      rmSync(workdir, { recursive: true, force: true });
    }
  },
};
