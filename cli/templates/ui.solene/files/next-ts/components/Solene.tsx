"use client";

/**
 * SOLÈNE · website hero, for React.
 *
 * The hero itself (markup, CSS, the living room of light and water, events,
 * cleanup) is solene-core.ts beside this file, shared with every framework
 * Praxis generates. This component renders the core's markup, so the server
 * HTML already carries the statement, and mounts the core on it once in the
 * browser.
 *
 *   <Solene />
 *   <Solene word="thermes" light="#ffd9c7" pace={2.2} onCta={() => openBooking()} />
 *
 * Props: see solene-core.ts (mark, word, statement, cta, nav, water, hours,
 * photo, light, pace, autoplay, sound, onCta).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./solene-core";

export default function Solene(props: Props) {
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
