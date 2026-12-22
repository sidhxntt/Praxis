// Runs a command in backend/ with backend/.env loaded, the way Docker Compose and the
// deploy targets give the API its settings: the {{serverStackName}} API reads only its
// environment and loads no .env file by itself. Variables already set in the shell win.
//
//   node scripts/backend.mjs <command> [args...]      (the root package.json's dev:backend)
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "backend");
const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error("usage: node scripts/backend.mjs <command> [args...]");
  process.exit(2);
}

const env = { ...process.env };
const file = path.join(backend, ".env");
if (existsSync(file)) {
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const key = line.slice(0, line.indexOf("=")).trim();
    let value = line.slice(line.indexOf("=") + 1).trim();
    const quoted = /^(["'])(.*)\1(\s+#.*)?$/.exec(value);
    if (quoted) value = quoted[2];
    else value = value.replace(/\s+#.*$/, "");
    if (!(key in process.env)) env[key] = value;
  }
} else {
  console.error("backend/.env is missing: the API starts with its development defaults. Copy backend/.env.example to backend/.env to set CORS_ORIGIN and the rest.");
}

const child = spawn(command, args, { cwd: backend, env, stdio: "inherit", shell: process.platform === "win32" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
child.on("error", (error) => {
  console.error(`${command}: ${error.message}`);
  process.exit(1);
});
