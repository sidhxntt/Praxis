import type { ReactNode } from "react";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { DocsProvider } from "@/components/docs/provider";
import { ConnectBanner } from "@/components/docs/connect-mcp";
import { ThemeToggle } from "@/components/theme";
import { source } from "@/lib/source";
import { REPO_URL } from "@/lib/site";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsProvider>
      <div className="docs-root contents">
        <DocsLayout
          tree={source.getPageTree()}
          githubUrl={REPO_URL}
          nav={{
            title: (
              <span className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] text-ink">
                <span className="h-4 w-4 rounded-full bg-brand" aria-hidden="true" />
                Praxis <span className="font-serif text-[20px] font-normal italic text-brand">docs</span>
              </span>
            ),
            url: "/",
            // On a phone the layout's own switch is inside the menu: keep one in the bar.
            children: <ThemeToggle className="ms-auto !grid text-fd-muted-foreground md:!hidden" />,
          }}
          links={[
            { text: "Home", url: "/" },
            { text: "UI templates", url: "/preview" },
            { text: "Starter prompts", url: "/prompts" },
          ]}
          sidebar={{ defaultOpenLevel: 1, banner: <ConnectBanner key="connect" /> }}
        >
          {children}
        </DocsLayout>
      </div>
    </DocsProvider>
  );
}
