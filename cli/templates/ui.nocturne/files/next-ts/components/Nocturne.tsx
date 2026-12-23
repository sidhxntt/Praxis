"use client";

/**
 * NOCTURNE · website hero, for React.
 *
 * The hero itself (markup, CSS, the loop, events, cleanup) is
 * nocturne-core.ts beside this file, shared with every framework Praxis
 * generates. This component renders the core's markup, so the server HTML
 * already carries the headline, and mounts the core on it once in the browser.
 *
 *   <Nocturne />
 *   <Nocturne accent="#9fd4ff" pace={6} onPlay={(title) => player.open(title)} />
 *
 * Props: see nocturne-core.ts (brand, accent, pace, haze, salt, sisters,
 * tide, north, sound, onPlay).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./nocturne-core";

export default function Nocturne(props: Props) {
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
