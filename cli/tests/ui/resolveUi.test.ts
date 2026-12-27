import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { waitForFallbackKey } from "../../src/ui/keypress";
import { browserLaunchCommand } from "../../src/ui/openBrowser";
import { resolveUiStyle } from "../../src/ui/resolveUi";
import { UiStyleId } from "../../src/ui/catalog";

function session(selection: Promise<UiStyleId>) {
  return {
    url: "http://127.0.0.1:43210/",
    selection,
    close: vi.fn(async () => undefined),
  };
}

describe("resolveUiStyle", () => {
  it("returns a selection made in the visual gallery", async () => {
    const gallery = session(Promise.resolve("omni"));
    const selectTerminal = vi.fn();
    await expect(resolveUiStyle({
      confirmGallery: vi.fn(async () => true),
      startGallery: vi.fn(async () => gallery),
      openBrowser: vi.fn(async () => true),
      selectTerminal,
      env: {},
    })).resolves.toBe("omni");
    expect(selectTerminal).not.toHaveBeenCalled();
  });

  it("uses terminal selection when the user declines the browser", async () => {
    const startGallery = vi.fn();
    await expect(resolveUiStyle({
      confirmGallery: vi.fn(async () => false),
      startGallery,
      openBrowser: vi.fn(),
      selectTerminal: vi.fn(async () => "vercel"),
      env: {},
    })).resolves.toBe("vercel");
    expect(startGallery).not.toHaveBeenCalled();
  });

  it.each([{ CI: "true" }, { TERM: "dumb" }])(
    "uses terminal selection in a headless environment %#",
    async (env) => {
      const confirmGallery = vi.fn();
      await expect(resolveUiStyle({
        confirmGallery,
        startGallery: vi.fn(),
        openBrowser: vi.fn(),
        selectTerminal: vi.fn(async () => "raycast"),
        env,
      })).resolves.toBe("raycast");
      expect(confirmGallery).not.toHaveBeenCalled();
    },
  );

  it("prints the address when the browser cannot be opened and falls back on a key", async () => {
    const gallery = session(new Promise(() => undefined));
    const log = vi.fn();
    await expect(resolveUiStyle({
      confirmGallery: vi.fn(async () => true),
      startGallery: vi.fn(async () => gallery),
      openBrowser: vi.fn(async () => false),
      selectTerminal: vi.fn(async () => "figma"),
      env: {},
      log,
      waitForKey: vi.fn(async () => "terminal" as const),
    })).resolves.toBe("figma");
    expect(gallery.close).toHaveBeenCalledOnce();
    expect(log.mock.calls.flat().join("\n")).toContain(
      "Could not open a browser. Open this address yourself: http://127.0.0.1:43210/",
    );
    expect(log.mock.calls.flat().join("\n")).toContain("press Enter to choose in the terminal");
  });

  it("prints the gallery address and lets a key press switch to the terminal", async () => {
    const gallery = session(new Promise(() => undefined));
    const log = vi.fn();
    let pressKey!: () => void;
    const waitForKey = vi.fn(() => new Promise<"terminal">((resolve) => {
      pressKey = () => resolve("terminal");
    }));
    const result = resolveUiStyle({
      confirmGallery: vi.fn(async () => true),
      startGallery: vi.fn(async () => gallery),
      openBrowser: vi.fn(async () => true),
      selectTerminal: vi.fn(async () => "omni"),
      env: {},
      log,
      waitForKey,
    });
    await vi.waitFor(() => expect(waitForKey).toHaveBeenCalled());
    expect(log.mock.calls[0][0]).toContain("open in your browser: http://127.0.0.1:43210/");
    pressKey();
    await expect(result).resolves.toBe("omni");
    expect(gallery.close).toHaveBeenCalledOnce();
  });

  it("treats Ctrl-C during the gallery wait as cancellation", async () => {
    const gallery = session(new Promise(() => undefined));
    const selectTerminal = vi.fn();
    await expect(resolveUiStyle({
      confirmGallery: vi.fn(async () => true),
      startGallery: vi.fn(async () => gallery),
      openBrowser: vi.fn(async () => true),
      selectTerminal,
      env: {},
      waitForKey: vi.fn(async () => "cancel" as const),
    })).rejects.toThrow("cancelled");
    expect(gallery.close).toHaveBeenCalledOnce();
    expect(selectTerminal).not.toHaveBeenCalled();
  });

  it("stops listening for keys once the browser selection arrives", async () => {
    let keySignal: AbortSignal | undefined;
    await expect(resolveUiStyle({
      confirmGallery: vi.fn(async () => true),
      startGallery: vi.fn(async () => session(Promise.resolve("omni"))),
      openBrowser: vi.fn(async () => true),
      selectTerminal: vi.fn(),
      env: {},
      waitForKey: (signal) => {
        keySignal = signal;
        return new Promise(() => undefined);
      },
    })).resolves.toBe("omni");
    expect(keySignal?.aborted).toBe(true);
  });

  it("falls back after gallery timeout or browser closure", async () => {
    const gallery = session(Promise.reject(new Error("timed out")));
    await expect(resolveUiStyle({
      confirmGallery: vi.fn(async () => true),
      startGallery: vi.fn(async () => gallery),
      openBrowser: vi.fn(async () => true),
      selectTerminal: vi.fn(async () => "notion"),
      env: {},
      waitForKey: () => new Promise(() => undefined),
    })).resolves.toBe("notion");
  });

  it("does not turn explicit cancellation into a terminal prompt", async () => {
    const controller = new AbortController();
    controller.abort();
    const selectTerminal = vi.fn();
    await expect(resolveUiStyle({
      confirmGallery: vi.fn(async () => true),
      startGallery: vi.fn(),
      openBrowser: vi.fn(),
      selectTerminal,
      env: {},
      signal: controller.signal,
    })).rejects.toThrow("cancelled");
    expect(selectTerminal).not.toHaveBeenCalled();
  });
});

describe("browserLaunchCommand", () => {
  it("uses argument arrays without shell interpolation on every supported platform", () => {
    const url = "http://127.0.0.1:43210/";
    expect(browserLaunchCommand(url, "darwin")).toEqual({ command: "open", args: [url] });
    expect(browserLaunchCommand(url, "win32")).toEqual({
      command: "cmd",
      args: ["/c", "start", "", url],
    });
    expect(browserLaunchCommand(url, "linux")).toEqual({ command: "xdg-open", args: [url] });
  });

  it("rejects non-loopback and non-http gallery URLs", () => {
    expect(() => browserLaunchCommand("https://example.com", "darwin"))
      .toThrow("loopback");
    expect(() => browserLaunchCommand("file:///tmp/gallery", "linux"))
      .toThrow("loopback");
  });
});

describe("waitForFallbackKey", () => {
  function fakeInput() {
    const input = new EventEmitter() as EventEmitter & Record<string, unknown>;
    Object.assign(input, {
      isTTY: true,
      isRaw: false,
      setRawMode: vi.fn((mode: boolean) => { input.isRaw = mode; }),
      resume: vi.fn(),
      pause: vi.fn(),
    });
    return input as never as Parameters<typeof waitForFallbackKey>[1] & EventEmitter & { isRaw: boolean };
  }

  it("resolves on Enter and restores the terminal", async () => {
    const input = fakeInput();
    const pending = waitForFallbackKey(new AbortController().signal, input);
    expect(input.isRaw).toBe(true);
    input.emit("data", Buffer.from("\r"));
    await expect(pending).resolves.toBe("terminal");
    expect(input.isRaw).toBe(false);
    expect(input.listenerCount("data")).toBe(0);
  });

  it("reports Ctrl-C as cancel", async () => {
    const input = fakeInput();
    const pending = waitForFallbackKey(new AbortController().signal, input);
    input.emit("data", "\u0003");
    await expect(pending).resolves.toBe("cancel");
  });

  it("releases stdin when aborted", async () => {
    const input = fakeInput();
    const controller = new AbortController();
    const pending = waitForFallbackKey(controller.signal, input);
    controller.abort();
    await expect(pending).resolves.toBe("terminal");
    expect(input.listenerCount("data")).toBe(0);
    expect(input.isRaw).toBe(false);
  });
});
