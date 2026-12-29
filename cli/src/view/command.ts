import path from "node:path";
import { praxisVersion } from "../config/record";
import { openBrowser } from "../ui/openBrowser";
import { viewProjectRoot } from "./data";
import { startViewServer, ViewServerOptions, ViewSession } from "./server";

export interface ViewCommandOptions {
  /** --project, or the current folder. */
  project?: string;
  port?: string;
  open: boolean;
}

export interface ViewIo {
  write: (text: string) => void;
  cwd?: string;
  praxisVersion?: string;
  templatesRoot?: string;
  /** Overrides for tests. */
  openBrowser?: (url: string) => Promise<boolean>;
  /** Resolves when the view should stop; Ctrl-C (SIGINT) or SIGTERM by default. */
  stopped?: (session: ViewSession) => Promise<void>;
  server?: Partial<ViewServerOptions>;
}

/** --port <n>: a TCP port, or 0 for a free one. */
export function parsePort(value: string | undefined): number {
  if (value === undefined) return 0;
  if (!/^\d{1,5}$/.test(value) || Number(value) > 65535) {
    throw Object.assign(new Error(`--port needs a port number from 0 to 65535, not "${value}".`), { exitCode: 2, name: "ViewUsageError" });
  }
  return Number(value);
}

/**
 * `praxiflow view`: serves the read-only dashboard on 127.0.0.1 until Ctrl-C.
 * Outside a project it throws ProjectNotFoundError (exit code 2). Writes nothing
 * in the project.
 */
export async function runViewCommand(options: ViewCommandOptions, io: ViewIo): Promise<number> {
  const here = io.cwd ?? process.cwd();
  const root = viewProjectRoot(options.project ? path.resolve(here, options.project) : here);
  const port = parsePort(options.port);
  let session: ViewSession;
  try {
    session = await startViewServer({
      root,
      port,
      praxisVersion: io.praxisVersion ?? praxisVersion(),
      templatesRoot: io.templatesRoot,
      ...io.server,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EADDRINUSE") {
      throw Object.assign(new Error(`Port ${port} is in use. Choose another with --port, or leave --port out for a free one.`), { exitCode: 3, name: "EnvironmentError" });
    }
    throw error;
  }
  const location = path.relative(here, root) || ".";
  io.write([
    `praxiflow view: ${location === "." ? "this project" : location}, read-only, on this machine only.`,
    `  ${session.url}`,
    "The link carries a session token: do not share it. Press Ctrl-C to stop.",
  ].join("\n"));
  if (options.open) {
    const opened = await (io.openBrowser ?? openBrowser)(session.url).catch(() => false);
    if (!opened) io.write("Could not open a browser; open the link above.");
  }
  await (io.stopped ?? waitForSignal)(session);
  await session.close();
  return 0;
}

function waitForSignal(): Promise<void> {
  return new Promise((resolve) => {
    const stop = () => {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
      resolve();
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  });
}
