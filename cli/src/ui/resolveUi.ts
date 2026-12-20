import * as p from "@clack/prompts";
import { startGallery, GallerySession } from "./gallery";
import { openBrowser } from "./openBrowser";
import { confirmVisualGallery, selectUiStyleInTerminal } from "./terminalSelector";
import { UiStyleId } from "./catalog";
import { FallbackKey, waitForFallbackKey } from "./keypress";

export interface ResolveUiDependencies {
  confirmGallery: () => Promise<boolean>;
  startGallery: (options: { signal?: AbortSignal }) => Promise<GallerySession>;
  openBrowser: (url: string) => Promise<boolean>;
  selectTerminal: () => Promise<UiStyleId>;
  env: NodeJS.ProcessEnv | Record<string, string | undefined>;
  signal?: AbortSignal;
  /** Prints the gallery address and the fallback hint. */
  log?: (message: string) => void;
  /** Resolves when the person asks to choose in the terminal instead. */
  waitForKey?: (signal: AbortSignal) => Promise<FallbackKey>;
}

const defaults: ResolveUiDependencies = {
  confirmGallery: confirmVisualGallery,
  startGallery,
  openBrowser,
  selectTerminal: selectUiStyleInTerminal,
  env: process.env,
  log: (message) => p.log.info(message),
  waitForKey: waitForFallbackKey,
};

export async function resolveUiStyle(
  dependencies: ResolveUiDependencies = defaults,
): Promise<UiStyleId> {
  const log = dependencies.log ?? (() => undefined);
  const waitForKey = dependencies.waitForKey ?? waitForFallbackKey;
  if (dependencies.signal?.aborted) throw new Error("UI selection cancelled");
  if (isHeadless(dependencies.env)) return dependencies.selectTerminal();
  if (!(await dependencies.confirmGallery())) return dependencies.selectTerminal();

  let gallery: GallerySession;
  try {
    gallery = await dependencies.startGallery({ signal: dependencies.signal });
  } catch {
    if (dependencies.signal?.aborted) throw new Error("UI selection cancelled");
    return dependencies.selectTerminal();
  }

  const opened = await dependencies.openBrowser(gallery.url);
  log(opened
    ? `The template gallery is open in your browser: ${gallery.url}`
    : `Could not open a browser. Open this address yourself: ${gallery.url}`);
  log("Choose a style there, or press Enter to choose in the terminal instead.");

  const keys = new AbortController();
  const outcome = await Promise.race([
    gallery.selection.then(
      (id) => ({ kind: "selected" as const, id }),
      () => ({ kind: "ended" as const }),
    ),
    waitForKey(keys.signal).then((key) => ({ kind: key })),
  ]);
  keys.abort();

  if (outcome.kind === "selected") return outcome.id;
  await gallery.close();
  if (outcome.kind === "cancel") {
    throw new Error("Operation cancelled");
  }
  if (dependencies.signal?.aborted) throw new Error("UI selection cancelled");
  if (outcome.kind === "ended") log("No style was chosen in the browser; choose one here.");
  return dependencies.selectTerminal();
}

function isHeadless(env: ResolveUiDependencies["env"]): boolean {
  const ci = env.CI?.toLowerCase();
  return (Boolean(ci) && ci !== "false" && ci !== "0") || env.TERM === "dumb";
}
