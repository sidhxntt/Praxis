"use client";

/**
 * Smart/Sphere · landing page, for React.
 *
 * The page itself (markup, CSS, film, events, cleanup) is sphere-core.ts beside
 * this file, shared with every framework Praxis generates. This
 * component renders the core's markup, so the server HTML already carries the
 * page's text, and mounts the core on it once in the browser.
 *
 * Props: see Props in sphere-core.ts (brand, cta, href, media, onAction).
 */

import { useLayoutEffect, useRef, useState } from "react";
import { mount, render, type Mounted, type Props } from "./sphere-core";

export default function Sphere(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const page = useRef<Mounted | null>(null);
  // The markup is written once; later props reach the core through update().
  const [html] = useState(() => render(props));

  // Before the paint: a page drawn in the browser must not show its still layout first.
  useLayoutEffect(() => {
    const mounted = mount(host.current!, props);
    page.current = mounted;
    return () => {
      page.current = null;
      mounted.destroy();
    };
    // Mounted once; the effect below hands the core every later change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    page.current?.update(props);
  });

  // The core turns motion on in the server's HTML before React arrives, so the root's class may differ.
  return <div ref={host} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
