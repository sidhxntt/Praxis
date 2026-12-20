export type FallbackKey = "terminal" | "cancel";

interface KeyInput {
  isTTY?: boolean;
  isRaw?: boolean;
  setRawMode?(mode: boolean): unknown;
  resume(): unknown;
  pause(): unknown;
  on(event: "data", listener: (chunk: Buffer | string) => void): unknown;
  off(event: "data", listener: (chunk: Buffer | string) => void): unknown;
}

/**
 * Resolves when the person presses a key while the browser gallery is open:
 * "cancel" for Ctrl-C, "terminal" for anything else. Without a terminal it
 * waits until `signal` aborts. Restores stdin when done so later prompts work.
 */
export function waitForFallbackKey(
  signal: AbortSignal,
  input: KeyInput = process.stdin,
): Promise<FallbackKey> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve("terminal");
    const raw = Boolean(input.isTTY && input.setRawMode);
    const wasRaw = Boolean(input.isRaw);
    const cleanup = () => {
      input.off("data", onData);
      signal.removeEventListener("abort", onAbort);
      if (raw) input.setRawMode!(wasRaw);
      input.pause();
    };
    const onData = (chunk: Buffer | string) => {
      cleanup();
      resolve(chunk.toString().includes("\u0003") ? "cancel" : "terminal");
    };
    const onAbort = () => {
      cleanup();
      resolve("terminal");
    };
    signal.addEventListener("abort", onAbort, { once: true });
    if (!input.isTTY) return;
    if (raw) input.setRawMode!(true);
    input.on("data", onData);
    input.resume();
  });
}
