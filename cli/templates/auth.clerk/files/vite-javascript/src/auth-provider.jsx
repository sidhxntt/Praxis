import { ClerkProvider } from "@clerk/react";
export function AuthProvider({ children }) { return <ClerkProvider publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}>{children}</ClerkProvider>; }
