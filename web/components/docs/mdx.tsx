import type { ComponentProps } from "react";
import defaultMdxComponents from "fumadocs-ui/mdx";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { Mermaid } from "./mermaid";
import { ThenPaste } from "./paste-next";

/**
 * Inline code that does not split a flag or a path in the middle on a narrow
 * screen: each short word stays whole, and a table scrolls instead. A code
 * block's children are elements, so it is left alone.
 */
function Code({ children, ...props }: ComponentProps<"code">) {
  if (typeof children !== "string") return <code {...props}>{children}</code>;
  return (
    <code {...props}>
      {children.split(/(\s+)/).map((word, index) =>
        word.length > 30 || !word.trim() ? (
          word
        ) : (
          <span key={index} className="whitespace-nowrap">
            {word}
          </span>
        ),
      )}
    </code>
  );
}

/**
 * Everything a page in web/docs/ may use without importing it. A new component
 * also needs its Markdown form in scripts/docs-content.mjs.
 */
export const mdxComponents = { ...defaultMdxComponents, code: Code, Steps, Step, Tabs, Tab, Mermaid, ThenPaste };
