"use client";

import { useEffect, useState } from "react";
import { ThemeToggle } from "./theme";
import { products, type ProductKey } from "@/lib/products";

/**
 * A slim bar that takes over once the hero (and its own nav) has scrolled away.
 * On a page without that hero it is `pinned`: always there, with links to the home page's sections.
 */
export function SiteNav({ product, pinned = false }: { product: ProductKey; pinned?: boolean }) {
  const p = products[product];
  const [scrolled, setScrolled] = useState(false);
  const shown = pinned || scrolled;
  const home = pinned ? "/" : "";

  useEffect(() => {
    if (pinned) return;
    const onScroll = () => setScrolled(window.scrollY > window.innerHeight * 0.85);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pinned]);

  const links = [
    { label: "Product", href: `${home}#product` },
    { label: "How it works", href: `${home}#how` },
    { label: "Try it", href: `${home}#try` },
    { label: "FAQ", href: `${home}#faqs` },
  ];

  return (
    <div
      className={`fixed inset-x-0 top-3 z-50 flex justify-center px-3 transition duration-300 ${
        shown ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-3 opacity-0"
      }`}
      aria-hidden={!shown}
    >
      <header className="flex w-full max-w-[760px] items-center gap-6 rounded-full bg-surface/80 py-2 pl-5 pr-2 text-[14px] font-medium shadow-[0_10px_30px_-14px_rgba(11,22,48,0.35),inset_0_0_0_1px_rgba(var(--line),0.07)] backdrop-blur-xl backdrop-saturate-150">
        <a href={`${home}#home`} tabIndex={shown ? 0 : -1} className="mr-auto flex items-center gap-2 text-[16px] font-semibold tracking-[-0.01em] text-ink">
          <span className="h-3.5 w-3.5 rounded-full bg-brand" aria-hidden="true" />
          {p.name}
        </a>
        <nav aria-label="Sections" className="hidden items-center gap-6 md:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} tabIndex={shown ? 0 : -1} className="text-ink/70 transition hover:text-ink">
              {l.label}
            </a>
          ))}
        </nav>
        <ThemeToggle tabIndex={shown ? 0 : -1} className="-mr-4 md:-mr-3" />
        <a href={p.docs} tabIndex={shown ? 0 : -1} className="pill pill-brand !px-[18px] !py-[9px] !text-[13.5px]">
          Docs
        </a>
      </header>
    </div>
  );
}
