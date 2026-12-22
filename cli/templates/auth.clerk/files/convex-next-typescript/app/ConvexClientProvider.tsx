"use client";

// Clerk signs users in; ConvexProviderWithClerk hands Clerk's session token
// (the "convex" JWT template) to the Convex client, so every query, mutation
// and action runs as the signed-in user and requireUser(ctx) sees them.
// app/layout.tsx wraps the app in this provider. Queries are live: components
// re-render when the data changes.
import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import type { ReactNode } from "react";
import { convexUrl } from "../lib/convex";

const convex = new ConvexReactClient(convexUrl);

export function ConvexClientProvider({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <ClerkProvider>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
