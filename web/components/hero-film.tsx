"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Props = {
  /** Path to the film under /public. */
  src: string;
  poster: string;
  /** Shown on the thumbnail and used as the dialog's accessible name. */
  title: string;
  /** Running time, e.g. "0:49". */
  duration: string;
};

type Phase = "closed" | "opening" | "open" | "closing";

const EASE = "cubic-bezier(.2, .8, .2, 1)";

/** Transform that puts `to` exactly over `from` (both viewport rects). */
function flip(from: DOMRect, to: DOMRect) {
  const sx = from.width / to.width;
  const sy = from.height / to.height;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
}

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function HeroFilm({ src, poster, title, duration }: Props) {
  const url = encodeURI(src);
  const thumbRef = useRef<HTMLButtonElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const backRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const [phase, setPhase] = useState<Phase>("closed");

  const open = () => {
    if (phase === "closed") setPhase(reducedMotion() ? "open" : "opening");
  };

  const close = useCallback(() => {
    const instant = reducedMotion();
    setPhase((p) => (p === "open" || p === "opening" ? (instant ? "closed" : "closing") : p));
  }, []);

  const start = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    video.play().catch(() => {
      video.muted = true;
      void video.play();
    });
  }, []);

  // Reduced motion skips the zoom: the dialog opens straight to "open", so start the film here.
  useEffect(() => {
    if (phase === "open" && reducedMotion()) start();
  }, [phase, start]);

  // Zoom in from the thumbnail, then play with sound.
  useLayoutEffect(() => {
    if (phase !== "opening") return;
    const frame = frameRef.current;
    const back = backRef.current;
    const thumb = thumbRef.current;
    if (!frame || !back || !thumb) return;

    const from = thumb.getBoundingClientRect();
    const to = frame.getBoundingClientRect();
    back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out", fill: "both" });
    const anim = frame.animate(
      [
        { transform: flip(from, to), borderRadius: "14px" },
        { transform: "none", borderRadius: "18px" },
      ],
      { duration: 520, easing: EASE, fill: "both" },
    );
    anim.onfinish = () => {
      setPhase("open");
    };
    start();
    return () => {
      anim.onfinish = null;
    };
  }, [phase, start]);

  // Zoom back into the thumbnail, then unmount.
  useLayoutEffect(() => {
    if (phase !== "closing") return;
    const frame = frameRef.current;
    const back = backRef.current;
    const thumb = thumbRef.current;
    videoRef.current?.pause();
    if (!frame || !back || !thumb) return;
    const from = thumb.getBoundingClientRect();
    const to = frame.getBoundingClientRect();
    frame.getAnimations().forEach((a) => a.cancel());
    back.getAnimations().forEach((a) => a.cancel());
    back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: "ease-in", fill: "both" });
    const anim = frame.animate(
      [
        { transform: "none", borderRadius: "18px" },
        { transform: flip(from, to), borderRadius: "14px" },
      ],
      { duration: 420, easing: EASE, fill: "both" },
    );
    anim.onfinish = () => setPhase("closed");
    return () => {
      anim.onfinish = null;
    };
  }, [phase]);

  // While open: Escape closes, the page doesn't scroll, focus sits in the dialog and returns after.
  const shown = phase !== "closed";
  useEffect(() => {
    if (!shown) return;
    const thumb = thumbRef.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "Tab") {
        // Two controls live in the dialog: the video and the close button. Keep focus between them.
        const items = [closeRef.current, videoRef.current].filter(Boolean) as HTMLElement[];
        const i = items.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        items[(i + (e.shiftKey ? items.length - 1 : 1)) % items.length]?.focus();
      }
    };
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = overflow;
      thumb?.focus({ preventScroll: true });
    };
  }, [shown, close]);

  return (
    <>
      <style>{css}</style>
      <button
        ref={thumbRef}
        type="button"
        className="hf-thumb"
        onClick={open}
        aria-haspopup="dialog"
        aria-label={`Play ${title} (${duration})`}
        data-hidden={shown || undefined}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- small static poster */}
        <img src={poster} alt="" width={1280} height={720} draggable={false} />
        <span className="hf-play" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
            <path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5z" />
          </svg>
        </span>
        <span className="hf-cap" aria-hidden="true">
          <span>{title}</span>
          <span className="hf-dur">{duration}</span>
        </span>
      </button>

      {shown &&
        createPortal(
          <div className="hf-layer" role="dialog" aria-modal="true" aria-label={title}>
            <div ref={backRef} className="hf-back" onClick={close} />
            <div ref={frameRef} className="hf-frame">
              <video
                ref={videoRef}
                src={url}
                poster={poster}
                playsInline
                controls={phase === "open"}
                preload="auto"
                onEnded={close}
              />
            </div>
            <button ref={closeRef} type="button" className="hf-close" onClick={close} aria-label="Close film">
              <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
              </svg>
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}

const css = `
.hf-thumb {
  position: absolute;
  right: 44px;
  bottom: 58px;
  z-index: 4;
  width: clamp(200px, 17cqi, 272px);
  aspect-ratio: 16 / 9;
  padding: 0;
  border: 0;
  border-radius: 14px;
  overflow: hidden;
  cursor: pointer;
  background: rgba(0, 0, 0, .25);
  color: #fff;
  font: inherit;
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, .28),
    0 18px 40px -18px color-mix(in srgb, var(--pxh-deep, #0b1530) 75%, transparent);
  transition: transform .35s cubic-bezier(.2, .8, .2, 1), box-shadow .35s, opacity .2s;
}
.hf-thumb[data-hidden] { opacity: 0; }
.hf-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform .6s cubic-bezier(.2, .8, .2, 1);
}
.hf-thumb::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, transparent 38%, rgba(0, 0, 0, .62));
  pointer-events: none;
}
.hf-thumb:hover { transform: translateY(-2px); box-shadow: 0 0 0 1px rgba(255, 255, 255, .5), 0 24px 48px -18px color-mix(in srgb, var(--pxh-deep, #0b1530) 85%, transparent); }
.hf-thumb:hover img { transform: scale(1.04); }
.hf-thumb:active { transform: scale(.98); }
.hf-thumb:focus-visible { outline: 2px solid var(--pxh-accent, #fff); outline-offset: 3px; }
.hf-play {
  position: absolute;
  left: 50%;
  top: 44%;
  z-index: 1;
  width: 40px;
  height: 40px;
  margin: -20px 0 0 -20px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  padding-left: 2px;
  background: rgba(255, 255, 255, .92);
  color: var(--pxh-ink, #111);
  box-shadow: 0 6px 18px -6px rgba(0, 0, 0, .5);
  transition: transform .35s cubic-bezier(.2, .8, .2, 1);
}
.hf-thumb:hover .hf-play { transform: scale(1.08); }
.hf-cap {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 9px;
  z-index: 1;
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
}
.hf-dur { opacity: .75; font-variant-numeric: tabular-nums; }

.hf-layer {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  padding: 24px;
}
.hf-back {
  position: absolute;
  inset: 0;
  background: rgba(6, 10, 22, .82);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
}
.hf-frame {
  position: relative;
  width: min(92vw, calc(84vh * 16 / 9), 1440px);
  aspect-ratio: 16 / 9;
  border-radius: 18px;
  overflow: hidden;
  background: #000;
  box-shadow: 0 40px 120px -30px rgba(0, 0, 0, .8), 0 0 0 1px rgba(255, 255, 255, .08);
  transform-origin: center;
  will-change: transform;
}
.hf-frame video { width: 100%; height: 100%; display: block; object-fit: cover; background: #000; }
.hf-frame video:focus-visible { outline: none; }
.hf-close {
  position: absolute;
  top: 18px;
  right: 18px;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  display: grid;
  place-items: center;
  cursor: pointer;
  color: #fff;
  background: rgba(255, 255, 255, .12);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .22);
  transition: background .2s;
}
.hf-close:hover { background: rgba(255, 255, 255, .22); }
.hf-close:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

@container (max-width: 860px) {
  .hf-thumb { right: 24px; bottom: 56px; width: 168px; border-radius: 12px; }
  .hf-cap { font-size: 11px; left: 10px; right: 10px; bottom: 7px; }
  .hf-play { width: 34px; height: 34px; margin: -17px 0 0 -17px; }
}
@container (max-width: 640px) {
  .hf-thumb { right: 20px; bottom: 54px; width: 132px; border-radius: 10px; }
  .hf-cap .hf-dur { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .hf-thumb, .hf-thumb img, .hf-play { transition: none; }
}
`;
