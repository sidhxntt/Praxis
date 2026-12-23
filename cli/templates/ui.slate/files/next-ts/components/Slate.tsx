"use client";

/**
 * SLATE · website hero, for React.
 *
 * The hero itself (markup, CSS, the camera, the walk, events, cleanup) is
 * slate-core.ts beside this file, shared with every framework Praxis
 * generates. This component renders the core's markup, so the server HTML
 * already carries the headline, and mounts the core on it once in the browser.
 *
 *   <Slate />
 *   <Slate word="FJELL" weather={1.5} onCta={() => openBrief()} />
 *
 * Props: see slate-core.ts (brand, word, script, cta, house, sky, clouds,
 * tone, weather, rain, autoplay, sound, onCta).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./slate-core";

export default function Slate(props: Props) {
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
