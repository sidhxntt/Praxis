"use client";

/**
 * FURROW · website hero, for React.
 *
 * The hero itself (markup, CSS, the sweep, events, cleanup) is
 * furrow-core.ts beside this file, shared with every framework Praxis
 * generates. This component renders the core's markup, so the server HTML
 * already carries the headline, and mounts the core on it once in the browser.
 *
 *   <Furrow />
 *   <Furrow accent="#9be7ff" pace={8} onCta={() => openDemo()} />
 *
 * Props: see furrow-core.ts (brand, headline, line, cta, photo, accent, pace,
 * zones, autoplay, sound, onCta, onPlan).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./furrow-core";

export type { FurrowZone } from "./furrow-core";

export default function Furrow(props: Props) {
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
