// construct-placeholder: temporary content, replace before release
"use client";
/*
 * /sound React hook. Optional: only for React apps. Keep sound.ts next to this file.
 *
 *   const { play, muted, setMuted } = useSound();
 *   <button onClick={() => play("tap")}>Save</button>
 *
 * Call `useSound({ world: "keys" })` once near the root (or call
 * `sound.configure` in a client-side provider). Other components can call
 * `useSound()` with no arguments.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { sound, type Moment, type SoundConfig } from "./sound";

export interface UseSound {
  play: (moment: Moment) => void;
  haptic: (moment: Moment) => void;
  muted: boolean;
  setMuted: (value: boolean) => void;
  toggleMuted: () => boolean;
}

const getMuted = (): boolean => sound.muted;
const getServerMuted = (): boolean => false;

export function useSound(config?: Partial<SoundConfig>): UseSound {
  const world = config?.world;
  const base = config?.base;
  const volume = config?.volume;
  const haptics = config?.haptics;
  const iosSwitchHaptics = config?.iosSwitchHaptics;
  const ext = config?.ext;

  useEffect(() => {
    if (!config) return;
    const next: Partial<SoundConfig> = {};
    if (world !== undefined) next.world = world;
    if (base !== undefined) next.base = base;
    if (volume !== undefined) next.volume = volume;
    if (haptics !== undefined) next.haptics = haptics;
    if (iosSwitchHaptics !== undefined) next.iosSwitchHaptics = iosSwitchHaptics;
    if (ext !== undefined) next.ext = ext;
    sound.configure(next);
    // `config` itself is a new object every render; the fields are the real inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, base, volume, haptics, iosSwitchHaptics, ext]);

  const muted = useSyncExternalStore(sound.subscribe, getMuted, getServerMuted);
  const play = useCallback((moment: Moment) => sound.play(moment), []);
  const haptic = useCallback((moment: Moment) => sound.haptic(moment), []);
  const setMuted = useCallback((value: boolean) => sound.setMuted(value), []);
  const toggleMuted = useCallback(() => sound.toggleMuted(), []);

  return { play, haptic, muted, setMuted, toggleMuted };
}

export { sound };
export type { Moment, SoundConfig };
