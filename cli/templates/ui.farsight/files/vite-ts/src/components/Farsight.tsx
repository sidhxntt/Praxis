"use client";

/**
 * FARSIGHT · website hero, for React.
 *
 * The hero itself (markup, CSS, the 3D ring, events, cleanup) is
 * farsight-core.ts beside this file, shared with every framework Praxis
 * generates. This component renders the core's markup, so the server HTML
 * already carries the headline, and mounts the core on it once in the browser.
 *
 *   <Farsight />
 *   <Farsight pace={1.4} glow={1.2} onOpen={(place) => router.push(`/places/${place.slug}`)} />
 *
 * Props: see farsight-core.ts (brand, cta, places, pace, glow, turn, sound,
 * onCta, onOpen).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./farsight-core";

export type { Place } from "./farsight-core";

export default function Farsight(props: Props) {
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
