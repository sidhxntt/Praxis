"use client";

/**
 * RITAGLIO · website hero, for React.
 *
 * The hero itself (markup, CSS, the stop-motion clock, events, cleanup) is
 * ritaglio-core.ts beside this file, shared with every framework Praxis
 * generates. This component renders the core's markup, so the server HTML
 * already carries the headline, and mounts the core on it once in the browser.
 *
 *   <Ritaglio />
 *   <Ritaglio line1="made by" line2="Hand" accent="#f5c63c" fps={8} />
 *
 * Props: see ritaglio-core.ts (brand, tag, line1, line2, lede, cta, accent,
 * fps, pool, swimmer, floater, diver, ball, ring, umbrella, lido, market,
 * parade, sound, onCta).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./ritaglio-core";

export default function Ritaglio(props: Props) {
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
