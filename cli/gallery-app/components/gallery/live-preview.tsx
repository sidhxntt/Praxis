"use client";

import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import type { Style } from "./gallery";

export const DEVICES = {
  desktop: { w: 1440, h: 900, label: "Desktop" },
  phone: { w: 390, h: 844, label: "Phone" },
} as const;
export type Device = keyof typeof DEVICES;

/** The template itself, running in its own page at a real device size and scaled to fit the stage; it scrolls with its film. */
export function LivePreview({ style, device }: { style: Style; device: Device }) {
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // A page picks its film and layout for the size it opens at, so each size is its own visit.
  const visit = `${style.id}-${device}`;
  const [loaded, setLoaded] = useState("");
  const [film, setFilm] = useState(true);
  useEffect(() => {
    if (!stage.current) return;
    const watch = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }));
    watch.observe(stage.current);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const request = new AbortController();
    setFilm(true);
    // The film is downloaded on demand; without a connection the page runs on its stills.
    fetch(`/media-status/${style.id}.json`, { signal: request.signal })
      .then((response) => response.json())
      .then((status: { film: boolean }) => setFilm(status.film))
      .catch(() => undefined);
    return () => request.abort();
  }, [style.id]);
  const size = DEVICES[device];
  // Desktop fills the 16:10 stage edge to edge; the phone sits whole inside it.
  const fit = device === "desktop" ? Math.max : Math.min;
  const scale = box.w && box.h ? fit(box.w / size.w, box.h / size.h) : 0;
  const poster = device === "phone" ? style.previews.mobile : style.previews.desktop;
  return (
    <div ref={stage} data-device={device} className="live-stage relative grid aspect-[16/10] w-full place-items-center overflow-hidden bg-muted">
      {scale > 0 && (
        <div className={cn("live-device relative overflow-hidden", device === "phone" && "rounded-xl border shadow-lg")} style={{ width: size.w * scale, height: size.h * scale }}>
          {loaded !== visit && <img className="absolute inset-0 size-full object-cover object-top" src={`/${poster.path}`} alt="" aria-hidden="true" />}
          <iframe
            key={visit}
            id="preview-frame"
            src={`/live/${style.id}/`}
            title={`${style.label} live preview`}
            onLoad={() => setLoaded(visit)}
            className="relative origin-top-left border-0"
            style={{ width: size.w, height: size.h, maxWidth: "none", transform: `scale(${scale})` }}
          />
        </div>
      )}
      {!film && <p role="status" className="live-offline absolute bottom-3 left-3 rounded-md border bg-popover px-3 py-1.5 text-xs shadow-sm">Showing stills: the film needs an internet connection.</p>}
    </div>
  );
}
