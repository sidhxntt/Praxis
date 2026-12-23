"use client";

/**
 * QUANTA · website hero, for React.
 *
 * The hero itself (markup, CSS, the particle ring, the live console, events,
 * cleanup) is quanta-core.ts beside this file, shared with every framework
 * Praxis generates. This component renders the core's markup, so the server
 * HTML already carries the headline, and mounts the core on it once in the
 * browser.
 *
 *   <Quanta />
 *   <Quanta model="Quanta 3 Mini" tps={2400} tone="#0a7d4b" accent="#ffe14a" />
 *
 * Props: see quanta-core.ts (brand, model, tps, tone, accent, ask, cta,
 * sound, onCta).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./quanta-core";

export default function Quanta(props: Props) {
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
