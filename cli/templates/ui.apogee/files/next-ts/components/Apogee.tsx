"use client";

/**
 * APOGEE · website hero, for React.
 *
 * The hero itself (markup, CSS, the planet, the moons, the self-play, events,
 * cleanup) is apogee-core.ts beside this file, shared with every framework
 * Praxis generates. This component renders the core's markup, so the server
 * HTML already carries the headline, and mounts the core on it once in the
 * browser.
 *
 *   <Apogee />
 *   <Apogee glow="#9fd8ff" turn={40} cta="SUBSCRIBE" onSubscribe={(email) => save(email)} />
 *
 * Props: see apogee-core.ts (brand, line1, line2, cta, readers, glow, turn,
 * sky, flat, planet, ridge, stars, mistA, mistB, grain, sound, onSubscribe).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./apogee-core";

export default function Apogee(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const hero = useRef<Hero | null>(null);
  // The markup is written once; later props reach the core through update().
  const [html] = useState(() => render(props));

  useEffect(() => {
    const mounted = mount(host.current!, props);
    hero.current = mounted;
    return () => {
      hero.current = null;
      mounted.destroy();
    };
    // Mounted once; the effect below hands the core every later change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    hero.current?.update(props);
  });

  return <div ref={host} dangerouslySetInnerHTML={{ __html: html }} />;
}
