"use client";

// app/layout.tsx wraps the app in this provider, so every component can use
// useQuery, useMutation and useAction from "convex/react" with the typed `api` from convex/_generated/api.
// Queries are live: components re-render when the data changes.
import { ConvexProvider, ConvexReactClient } from "convex/react";
import type { ReactNode } from "react";
import { convexUrl } from "../lib/convex";

const convex = new ConvexReactClient(convexUrl);

export function ConvexClientProvider({ children }: Readonly<{ children: ReactNode }>) {
  return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}
