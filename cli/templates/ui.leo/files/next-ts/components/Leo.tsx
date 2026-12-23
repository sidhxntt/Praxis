"use client";

/**
 * LEO · website hero, for React.
 *
 * The hero itself (markup, CSS, the head turn, the dolly, the prints, events,
 * cleanup) is leo-core.ts beside this file, shared with every framework Praxis
 * generates. This component renders the core's markup, so the server HTML
 * already carries the headline, and mounts the core on it once in the browser.
 *
 *   <Leo />
 *   <Leo ink="#1f3fd6" name="Leo" />
 *
 * Props: see leo-core.ts (ink, ground, name, fullName, line, cta, body, heads,
 * prints, roll, sound, onCta).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./leo-core";

export default function Leo(props: Props) {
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
