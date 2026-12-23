"use client";

/**
 * SAYSO · website hero, for React.
 *
 * The hero itself (markup, CSS, the device and its canvas grill, events,
 * cleanup) is sayso-core.ts beside this file, shared with every framework
 * Praxis generates. This component renders the core's markup, so the server
 * HTML already carries the headline, and mounts the core on it once in the
 * browser.
 *
 *   <Sayso />
 *   <Sayso tone="#1f4fff" set="work" onSpeak={() => recorder.start()} onSend={(text) => build(text)} />
 *
 * Props: see sayso-core.ts (brand, line, line2, cta, tone, set, sound,
 * autoplay, onSpeak, onSend).
 */

import { useEffect, useRef, useState } from "react";
import { mount, render, type Hero, type Props } from "./sayso-core";

export default function Sayso(props: Props) {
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
