// construct-placeholder: temporary content, replace before release
/*
 * /sound web kit. Zero dependencies. Copy this file into your app.
 *
 *   import { sound } from "./sound";
 *   sound.configure({ world: "keys" });   // once, on the client
 *   sound.play("tap");                     // in the shared Button's onClick
 *   sound.play("success");                 // after the request resolves
 *
 * What it does
 * - Loads the chosen world's takes (4 per moment) from `${base}/${world}/${moment}-${n}.wav`
 *   (or .m4a with `ext: "m4a"`).
 * - Creates the AudioContext lazily and unlocks it on the first user gesture.
 *   It never plays before the user has interacted with the page.
 * - Picks a random take for each play, never the same take twice in a row.
 * - Adds a tiny pitch jitter (up to 2 %) so repeats feel played, not looped.
 * - Mute is saved in localStorage ("sound:muted").
 * - Haptics: navigator.vibrate where it exists (Android browsers). Skipped when the
 *   user prefers reduced motion. iOS Safari has no Vibration API; see `iosSwitchHaptics`.
 * - Safe to import during SSR: nothing touches `window` until a function is called.
 * - Every play dispatches `sound:play` on window, so `/sound check` can see it.
 *
 * Only erasable TypeScript syntax is used (no enums), so it also runs through
 * plain type stripping.
 */

export type Moment = "tap" | "toggle" | "send" | "success" | "error" | "notify" | "open";
export type World = "keys" | "bell" | "wood" | "marimba" | "ceramic";

export interface SoundConfig {
  /** Which sound world to load. */
  world: World;
  /** Base URL of the sounds folder. Files live at `${base}/${world}/${moment}-${n}.wav`. */
  base: string;
  /** Master volume, 0..1. */
  volume: number;
  /** Vibrate on Android browsers. Always off when the user prefers reduced motion. */
  haptics: boolean;
  /**
   * Opt-in. iOS Safari 18+ only. Fires one light system tick by clicking a hidden
   * `<input type="checkbox" switch>` label. Works only inside a user gesture,
   * gives one kind of tick, and cannot express patterns. Real iPhone haptics need
   * a native app (SwiftUI or React Native).
   */
  iosSwitchHaptics: boolean;
  /** Takes per moment. The library ships 4. */
  takes: number;
  /** File type to load. The library ships .wav (every browser) and .m4a (smaller). */
  ext: "wav" | "m4a";
}

export interface PlayDetail {
  moment: Moment;
  /** 1-based take number. */
  take: number;
  /** performance.now() when the sound was started. */
  t: number;
}

export interface HapticDetail {
  moment: Moment;
  pattern: number | readonly number[];
  via: "vibrate" | "ios-switch";
  t: number;
}

export const MOMENTS: readonly Moment[] = ["tap", "toggle", "send", "success", "error", "notify", "open"];

/** Moments each world has a sound for. A missing moment plays its haptic only. */
export const WORLD_MOMENTS: Readonly<Record<World, readonly Moment[]>> = {
  keys: MOMENTS,
  bell: MOMENTS,
  wood: ["tap", "toggle", "send", "success", "error", "notify"],
  marimba: ["tap", "toggle", "send", "success", "error", "notify"],
  ceramic: MOMENTS,
};

/*
 * One haptic table for every platform.
 *
 * moment   iOS (UIKit)                 Android (native)              web (navigator.vibrate)
 * tap      impact .light               EFFECT_TICK                   8
 * toggle   selection                   EFFECT_TICK / CLOCK_TICK      5
 * send     impact .medium              EFFECT_CLICK                  12
 * success  notification .success      EFFECT_DOUBLE_CLICK / CONFIRM [10, 60, 18]
 * error    notification .error        EFFECT_HEAVY_CLICK / REJECT   [20, 40, 20, 40, 20]
 * notify   impact .light x2            EFFECT_DOUBLE_CLICK           [8, 80, 8]
 * open     impact .soft                EFFECT_TICK                   6
 */
export const HAPTICS: Readonly<Record<Moment, number | readonly number[]>> = {
  tap: 8,
  toggle: 5,
  send: 12,
  success: [10, 60, 18],
  error: [20, 40, 20, 40, 20],
  notify: [8, 80, 8],
  open: 6,
};

const MUTE_KEY = "sound:muted";

type Listener = () => void;

export interface SoundKit {
  configure(options?: Partial<SoundConfig>): void;
  play(moment: Moment): void;
  haptic(moment: Moment): void;
  setMuted(value: boolean): void;
  toggleMuted(): boolean;
  readonly muted: boolean;
  readonly config: Readonly<SoundConfig>;
  /** Resolves when the current world's files are fetched and decoded. */
  ready(): Promise<void>;
  /** Called whenever mute changes. Returns an unsubscribe function. */
  subscribe(listener: Listener): () => void;
}

function createSound(): SoundKit {
  let cfg: SoundConfig = {
    world: "keys",
    base: "/sounds",
    volume: 0.6,
    haptics: true,
    iosSwitchHaptics: false,
    takes: 4,
    ext: "wav",
  };
  let configured = false;
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let buffers = new Map<Moment, (AudioBuffer | null)[]>();
  let raw = new Map<Moment, (ArrayBuffer | null)[]>();
  let loading: Promise<void> = Promise.resolve();
  let generation = 0;
  let unlockAttached = false;
  let warned = false;
  let mutedCache: boolean | null = null;
  let reducedMotion: MediaQueryList | null = null;
  const last = new Map<Moment, number>();
  const listeners = new Set<Listener>();

  const inBrowser = (): boolean => typeof window !== "undefined" && typeof document !== "undefined";

  function readMuted(): boolean {
    if (mutedCache !== null) return mutedCache;
    let value = false;
    if (inBrowser()) {
      try {
        value = window.localStorage.getItem(MUTE_KEY) === "1";
      } catch {
        value = false;
      }
    }
    mutedCache = value;
    return value;
  }

  function hasActivated(): boolean {
    const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    return ua ? ua.hasBeenActive : ctx !== null && ctx.state === "running";
  }

  function audioContextCtor(): typeof AudioContext | undefined {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    return w.AudioContext || w.webkitAudioContext;
  }

  function decode(c: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
    return new Promise<AudioBuffer>((resolve, reject) => {
      // Callback form keeps older Safari working; the promise form covers the rest.
      const p = c.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
      if (p && typeof p.then === "function") p.then(resolve, reject);
    });
  }

  function offlineDecoder(): BaseAudioContext | null {
    const w = window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext };
    if (!w.OfflineAudioContext) return null;
    try {
      // An offline context decodes without a user gesture and without starting audio output.
      return new w.OfflineAudioContext(1, 1, 48000);
    } catch {
      return null;
    }
  }

  function warnOnce(message: string): void {
    if (warned) return;
    warned = true;
    console.warn(`[sound] ${message}`);
  }

  function load(): Promise<void> {
    const gen = ++generation;
    const { world, base, takes, ext } = cfg;
    const moments = WORLD_MOMENTS[world] || [];
    buffers = new Map();
    raw = new Map();
    last.clear();
    const decoder = offlineDecoder();
    const root = base.replace(/\/+$/, "");
    const jobs: Promise<void>[] = [];
    for (const moment of moments) {
      const slots: (AudioBuffer | null)[] = new Array(takes).fill(null);
      const rawSlots: (ArrayBuffer | null)[] = new Array(takes).fill(null);
      buffers.set(moment, slots);
      raw.set(moment, rawSlots);
      for (let i = 0; i < takes; i++) {
        const url = `${root}/${world}/${moment}-${i + 1}.${ext}`;
        jobs.push(
          fetch(url)
            .then((res) => {
              if (!res.ok) throw new Error(`${res.status} ${url}`);
              return res.arrayBuffer();
            })
            .then(async (data) => {
              if (gen !== generation) return;
              const target = decoder || ctx;
              if (!target) {
                rawSlots[i] = data; // decoded once the real context exists
                return;
              }
              const buf = await decode(target, data);
              if (gen === generation) slots[i] = buf;
            })
            .catch((err: unknown) => {
              warnOnce(`could not load ${url} (${String(err)}). Check that the files are in ${root}/${world}/.`);
            }),
        );
      }
    }
    loading = Promise.all(jobs).then(() => undefined);
    return loading;
  }

  function decodePending(c: AudioContext): void {
    const gen = generation;
    raw.forEach((rawSlots, moment) => {
      const slots = buffers.get(moment);
      if (!slots) return;
      rawSlots.forEach((data, i) => {
        if (!data) return;
        rawSlots[i] = null;
        decode(c, data)
          .then((buf) => {
            if (gen === generation) slots[i] = buf;
          })
          .catch(() => warnOnce(`could not decode ${moment}-${i + 1}.${cfg.ext}`));
      });
    });
  }

  function ensureContext(): AudioContext | null {
    if (ctx) {
      if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
      return ctx;
    }
    const Ctor = audioContextCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor({ latencyHint: "interactive" });
    } catch {
      return null;
    }
    // Safari 17+: an ambient session mixes with other audio and respects the silent switch.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) {
      try {
        session.type = "ambient";
      } catch {
        /* not supported */
      }
    }
    master = ctx.createGain();
    master.gain.value = cfg.volume;
    master.connect(ctx.destination);
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    decodePending(ctx);
    return ctx;
  }

  function onGesture(): void {
    const c = ensureContext();
    if (c && c.state === "running") detachUnlock();
    else if (c) void c.resume().then(() => detachUnlock(), () => undefined);
  }

  const gestureEvents = ["pointerdown", "touchend", "keydown", "click"] as const;

  function attachUnlock(): void {
    if (unlockAttached || !inBrowser()) return;
    unlockAttached = true;
    for (const type of gestureEvents) window.addEventListener(type, onGesture, { capture: true, passive: true });
  }

  function detachUnlock(): void {
    if (!unlockAttached) return;
    unlockAttached = false;
    for (const type of gestureEvents) window.removeEventListener(type, onGesture, { capture: true });
  }

  function prefersReducedMotion(): boolean {
    if (typeof window.matchMedia !== "function") return false;
    if (!reducedMotion) reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    return reducedMotion.matches;
  }

  function iosSwitchTick(): boolean {
    // Safari 18+: clicking the label of a switch checkbox plays the system haptic.
    try {
      const label = document.createElement("label");
      label.setAttribute("aria-hidden", "true");
      label.style.display = "none";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("switch", "");
      input.tabIndex = -1;
      label.appendChild(input);
      document.head.appendChild(label);
      label.click();
      label.remove();
      return true;
    } catch {
      return false;
    }
  }

  function haptic(moment: Moment): void {
    if (!inBrowser() || !cfg.haptics) return;
    if (prefersReducedMotion()) return;
    if (!hasActivated()) return; // browsers block vibration before the first gesture
    const pattern = HAPTICS[moment];
    let via: HapticDetail["via"] | null = null;
    if (typeof navigator.vibrate === "function") {
      try {
        if (navigator.vibrate(pattern as number | number[])) via = "vibrate";
      } catch {
        /* ignored */
      }
    } else if (cfg.iosSwitchHaptics && iosSwitchTick()) {
      via = "ios-switch";
    }
    if (via) {
      window.dispatchEvent(
        new CustomEvent<HapticDetail>("sound:haptic", { detail: { moment, pattern, via, t: performance.now() } }),
      );
    }
  }

  function pickTake(moment: Moment, slots: (AudioBuffer | null)[]): number {
    const ready: number[] = [];
    slots.forEach((b, i) => {
      if (b) ready.push(i);
    });
    if (ready.length === 0) return -1;
    const prev = last.get(moment);
    const pool = ready.length > 1 && prev !== undefined ? ready.filter((i) => i !== prev) : ready;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function play(moment: Moment): void {
    if (!inBrowser()) return;
    if (!configured) configure();
    haptic(moment);
    if (readMuted()) return;
    const slots = buffers.get(moment);
    if (!slots) return; // this world has no sound for this moment: haptic only
    if (!ctx && !hasActivated()) return; // never play before the first user gesture
    const c = ensureContext();
    if (!c || !master) return;
    const take = pickTake(moment, slots);
    if (take < 0) return; // still loading: a late sound is worse than none
    const buffer = slots[take];
    if (!buffer) return;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * 0.02;
    src.connect(master);
    src.start(0);
    last.set(moment, take);
    window.dispatchEvent(
      new CustomEvent<PlayDetail>("sound:play", { detail: { moment, take: take + 1, t: performance.now() } }),
    );
  }

  function configure(options: Partial<SoundConfig> = {}): void {
    const prev = cfg;
    cfg = { ...cfg, ...options };
    cfg.volume = Math.min(1, Math.max(0, Number.isFinite(cfg.volume) ? cfg.volume : 0.6));
    if (master) master.gain.value = cfg.volume;
    if (!inBrowser()) return;
    attachUnlock();
    const needsLoad =
      !configured || prev.world !== cfg.world || prev.base !== cfg.base || prev.takes !== cfg.takes || prev.ext !== cfg.ext;
    configured = true;
    if (needsLoad) void load();
  }

  function notify(): void {
    listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        /* a listener error must not break sound */
      }
    });
  }

  function setMuted(value: boolean): void {
    mutedCache = value;
    if (inBrowser()) {
      try {
        window.localStorage.setItem(MUTE_KEY, value ? "1" : "0");
      } catch {
        /* private mode or storage blocked: keep it in memory */
      }
    }
    notify();
  }

  return {
    configure,
    play,
    haptic,
    setMuted,
    toggleMuted() {
      setMuted(!readMuted());
      return readMuted();
    },
    get muted() {
      return readMuted();
    },
    get config() {
      return cfg;
    },
    ready() {
      return loading;
    },
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const sound: SoundKit = createSound();
export default sound;
