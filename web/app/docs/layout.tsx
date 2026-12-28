import type { ReactNode } from "react";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { DocsProvider } from "@/components/docs/provider";
import { CopyDocs } from "@/components/docs/copy-actions";
import { source } from "@/lib/source";
import { REPO_URL } from "@/lib/site";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsProvider>
      <div className="docs-root contents">
        <DocsLayout
          tree={source.getPageTree()}
          githubUrl={REPO_URL}
          themeSwitch={{ enabled: false }}
          nav={{
            title: (
              <span className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] text-ink">
                <span className="h-4 w-4 rounded-full bg-brand" aria-hidden="true" />
                Praxis <span className="font-serif text-[20px] font-normal italic text-brand">docs</span>
              </span>
            ),
            url: "/",
          }}
          links={[
            { text: "Home", url: "/" },
            { text: "UI templates", url: "/preview" },
          ]}
          sidebar={{ defaultOpenLevel: 1, banner: <CopyDocs key="copy-docs" /> }}
        >
          {children}
        </DocsLayout>
      </div>
    </DocsProvider>
  );
}
