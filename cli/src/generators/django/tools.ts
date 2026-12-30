import { spawn } from "node:child_process";
import type { PythonTool } from "../../foundation/pythonTool";
import { NO_DATABASE_URL } from "../../verify/steps/common";
import { GeneratorError } from "../types";

/**
 * The project's own Python tools, which the Django generators run after they
 * write: the formatter on the files they wrote (`pdm run ruff format`), so
 * the project's format check passes, and `pdm run schema`, which rewrites
 * openapi/openapi.yaml from the views with drf-spectacular, so the committed
 * contract matches the code exactly (`pdm run schema-check`). A project that
 * uses uv runs the same two with it.
 */
export interface PythonTools {
  format(backendDir: string, files: string[]): Promise<void>;
  schema(backendDir: string): Promise<void>;
}

export const pythonTools = (tool: PythonTool = "pdm"): PythonTools => ({
  async format(backendDir, files) {
    if (files.length) await run(tool, ["run", "ruff", "format", "--quiet", ...files], backendDir);
  },
  async schema(backendDir) {
    await run(tool, tool === "uv" ? ["run", "python", "manage.py", "openapi"] : ["run", "schema"], backendDir);
  },
});

const INSTALL: Readonly<Record<PythonTool, string>> = {
  pdm: "Install PDM (https://pdm-project.org) and the project's dependencies (pdm install).",
  uv: "Install uv (https://docs.astral.sh/uv) and the project's dependencies (uv sync).",
};

function run(command: PythonTool, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      // Neither asks a database, and settings that were there before Praxis may refuse to load without the variable.
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL || NO_DATABASE_URL },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => { output += chunk.toString("utf8"); });
    child.stderr.on("data", (chunk: Buffer) => { output += chunk.toString("utf8"); });
    child.on("error", (error: NodeJS.ErrnoException) => {
      reject(error.code === "ENOENT"
        ? new GeneratorError("missing_tools", `${command} is not installed, so the generator could not run "${command} ${args.join(" ")}". ${INSTALL[command]}`)
        : error);
    });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited with code ${code}:\n${output.trim()}`));
    });
  });
}
