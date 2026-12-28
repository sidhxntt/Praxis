"use client";

import type { ReactNode } from "react";
import { ThemeProvider as NextThemes, useTheme } from "next-themes";

/**
 * Light or dark for the whole site: the system's preference until the visitor
 * chooses, then remembered. next-themes puts `.dark` on <html> with a script
 * that runs before the page is painted.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemes attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </NextThemes>
  );
}

/** Both icons are in the page and CSS shows one, so it is right before React is. */
export function ThemeToggle({ className = "", tabIndex }: { className?: string; tabIndex?: number }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      tabIndex={tabIndex}
      className={`theme-toggle ${className}`}
      aria-label="Toggle dark mode"
      title="Toggle dark mode"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="theme-moon">
        <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
      </svg>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="theme-sun">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    </button>
  );
}
