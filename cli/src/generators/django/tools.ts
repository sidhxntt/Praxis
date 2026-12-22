import { spawn } from "node:child_process";
import { GeneratorError } from "../types";

/**
 * The project's own Python tools, which the Django generators run after they
 * write: the formatter on the files they wrote (`pdm run ruff format`), so
 * the project's format check passes, and `pdm run schema`, which rewrites
 * openapi/openapi.yaml from the views with drf-spectacular, so the committed
 * contract matches the code exactly (`pdm run schema-check`).
 */
export interface PythonTools {
  format(backendDir: string, files: string[]): Promise<void>;
  schema(backendDir: string): Promise<void>;
}

export const defaultPythonTools: PythonTools = {
  async format(backendDir, files) {
    if (files.length) await run("pdm", ["run", "ruff", "format", "--quiet", ...files], backendDir);
  },
  async schema(backendDir) {
    await run("pdm", ["run", "schema"], backendDir);
  },
};

function run(command: string, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => { output += chunk.toString("utf8"); });
    child.stderr.on("data", (chunk: Buffer) => { output += chunk.toString("utf8"); });
    child.on("error", (error: NodeJS.ErrnoException) => {
      reject(error.code === "ENOENT"
        ? new GeneratorError("missing_tools", `${command} is not installed, so the generator could not run "${command} ${args.join(" ")}". Install PDM (https://pdm-project.org) and the project's dependencies (pdm install).`)
        : error);
    });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited with code ${code}:\n${output.trim()}`));
    });
  });
}
