"use client";

import { useEffect, useId, useState } from "react";
import { useTheme } from "next-themes";

/** The diagrams' colours: the site's blue on white, and on navy in the dark. */
const PALETTES = {
  light: {
    background: "#f3f7ff",
    primaryColor: "#ffffff",
    primaryTextColor: "#0b1630",
    primaryBorderColor: "#2563eb",
    secondaryColor: "#e7efff",
    tertiaryColor: "#f3f7ff",
    lineColor: "#1d4ed8",
    edgeLabelBackground: "#f3f7ff",
  },
  dark: {
    darkMode: true,
    background: "#111d42",
    primaryColor: "#1a2a5c",
    primaryTextColor: "#e7edfb",
    primaryBorderColor: "#5b8cff",
    secondaryColor: "#20336b",
    tertiaryColor: "#14224b",
    lineColor: "#9dbcff",
    textColor: "#e7edfb",
    edgeLabelBackground: "#111d42",
  },
};

export function Mermaid({ chart }: { chart: string }) {
  const id = `mermaid-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const { resolvedTheme } = useTheme();
  const [svg, setSvg] = useState<string>();

  useEffect(() => {
    if (!resolvedTheme) return;
    let current = true;
    void (async () => {
      const { default: mermaid } = await import("mermaid");
      const fontFamily = getComputedStyle(document.body).fontFamily;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        fontFamily,
        themeVariables: { fontFamily, fontSize: "14px", ...PALETTES[resolvedTheme === "dark" ? "dark" : "light"] },
      });
      await document.fonts.ready;
      const rendered = await mermaid.render(`${id}-${resolvedTheme}`, chart.replaceAll("\\n", "\n"));
      // A drawing needs a name for screen readers; its own words stay readable.
      if (current) setSvg(rendered.svg.replace("<svg ", '<svg aria-label="Diagram" '));
    })().catch(() => current && setSvg(""));
    return () => {
      current = false;
    };
  }, [chart, id, resolvedTheme]);

  // Until it is drawn, and if it cannot be, the diagram's own text is shown.
  if (!svg) return <pre className="docs-mermaid text-[13px]">{chart}</pre>;
  return <div className="docs-mermaid" dangerouslySetInnerHTML={{ __html: svg }} />;
}
