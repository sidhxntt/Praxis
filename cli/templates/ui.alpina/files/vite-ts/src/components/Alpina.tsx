"use client";

/**
 * ALPINA · website hero, for React.
 *
 * The hero itself (markup, CSS, the WebGL valley, the train, the booking pill,
 * events, cleanup) is alpina-core.ts beside this file, shared with every
 * framework Praxis generates. This component renders the core's markup, so the
 * server HTML already carries the headline, and mounts the core on it once in
 * the browser.
 *
 *   <Alpina />
 *   <Alpina speed={1.4} accent="#1f5fae" cta="See the cabins" />
 *
 * Props: see alpina-core.ts (brand, cta, accent, speed, plate, train, fg,
 * masks, sound, onBook).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./alpina-core";

export default function Alpina(props: Props) {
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
