"use client";

/**
 * COMMONS · website hero, for React.
 *
 * The hero itself (markup, CSS, the lawn and everything moving on it, events,
 * cleanup) is commons-core.ts beside this file, shared with every framework
 * Praxis generates. This component renders the core's markup, so the server
 * HTML already carries the headline, and mounts the core on it once in the
 * browser.
 *
 *   <Commons />
 *   <Commons lawn="#6fb35a" pace={1.3} park="Villa Borghese · the pine lawn" />
 *
 * Props: see commons-core.ts (brand, title, lede, cta, chip, search, park,
 * people, shade, lawn, pace, the twelve cut-outs, sound, onCta, onSearch).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./commons-core";

export default function Commons(props: Props) {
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
