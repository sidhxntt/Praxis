"use client";

// Wrap the app in this provider (in app/layout.jsx: <body><ConvexClientProvider>
// {children}</ConvexClientProvider></body>) to use useQuery, useMutation and
// useAction from "convex/react" with the `api` from convex/_generated/api.
// Queries are live: components re-render when the data changes.
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { convexUrl } from "../lib/convex";

const convex = new ConvexReactClient(convexUrl);

export function ConvexClientProvider({ children }) {
  return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}
