"use client";

import { useEffect, useId, useState } from "react";

/** The documentation's diagrams, drawn in the site's blue and white. */
export function Mermaid({ chart }: { chart: string }) {
  const id = `mermaid-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [svg, setSvg] = useState<string>();

  useEffect(() => {
    let current = true;
    void (async () => {
      const { default: mermaid } = await import("mermaid");
      const fontFamily = getComputedStyle(document.body).fontFamily;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        fontFamily,
        themeVariables: {
          fontFamily,
          fontSize: "14px",
          background: "#f3f7ff",
          primaryColor: "#ffffff",
          primaryTextColor: "#0b1630",
          primaryBorderColor: "#2563eb",
          secondaryColor: "#e7efff",
          tertiaryColor: "#f3f7ff",
          lineColor: "#1d4ed8",
          edgeLabelBackground: "#f3f7ff",
        },
      });
      await document.fonts.ready;
      const rendered = await mermaid.render(id, chart.replaceAll("\\n", "\n"));
      if (current) setSvg(rendered.svg);
    })().catch(() => current && setSvg(""));
    return () => {
      current = false;
    };
  }, [chart, id]);

  // Until it is drawn, and if it cannot be, the diagram's own text is shown.
  if (!svg) return <pre className="docs-mermaid text-[13px]">{chart}</pre>;
  return <div className="docs-mermaid" dangerouslySetInnerHTML={{ __html: svg }} />;
}
