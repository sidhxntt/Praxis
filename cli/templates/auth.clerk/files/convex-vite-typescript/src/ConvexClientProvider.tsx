// Clerk signs users in; ConvexProviderWithClerk hands Clerk's session token
// (the "convex" JWT template) to the Convex client, so every query, mutation
// and action runs as the signed-in user and requireUser(ctx) sees them.
// src/main.tsx wraps <App /> in this provider. Queries are live: components
// re-render when the data changes.
import { ClerkProvider, useAuth } from "@clerk/clerk-react";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import type { ReactNode } from "react";
import { convexUrl } from "./lib/convex";

const convex = new ConvexReactClient(convexUrl);

export function requirePublishableKey(value: string | undefined): string {
  if (!value) {
    throw new Error("VITE_CLERK_PUBLISHABLE_KEY is not set. Add the Clerk publishable key to .env.local (see .env.example).");
  }
  return value;
}

const publishableKey = requirePublishableKey(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);

export function ConvexClientProvider({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <ClerkProvider publishableKey={publishableKey}>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
