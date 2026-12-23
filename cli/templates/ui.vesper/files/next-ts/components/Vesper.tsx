"use client";

/**
 * VESPER · website hero, for React.
 *
 * The hero itself (markup, CSS, the floating tiles, events, cleanup) is
 * vesper-core.ts beside this file, shared with every framework Praxis
 * generates. This component renders the core's markup, so the server HTML
 * already carries the headline, and mounts the core on it once in the browser.
 *
 *   <Vesper />
 *   <Vesper line={"Your day,\nread for you."} light="#2f6bff" depth={1.4} />
 *
 * Props: see vesper-core.ts (brand, line, cta, figure, light, depth, sound,
 * onCta).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./vesper-core";

export default function Vesper(props: Props) {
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
