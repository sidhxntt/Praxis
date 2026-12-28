"use client";

import type { ReactNode } from "react";
import { RootProvider } from "fumadocs-ui/provider/next";
import { StaticSearchDialog } from "./search-dialog";

/** Light only, like the rest of the site; search runs in the browser. */
export function DocsProvider({ children }: { children: ReactNode }) {
  return (
    <RootProvider theme={{ enabled: false }} search={{ SearchDialog: StaticSearchDialog }}>
      {children}
    </RootProvider>
  );
}
