"use client";

import { ConvexAuthNextjsProvider } from "@convex-dev/auth/nextjs";
import { ConvexReactClient } from "convex/react";
import { useEffect, type ReactNode } from "react";
import { AuthProvider, useAuthContext } from "@/lib/contexts/AuthContext";
import { PageContextProvider } from "@/lib/ai/page-context";
import { isSaving } from "@/lib/saveGuard";

// Validate required environment variable with explicit error message
const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!convexUrl) {
  throw new Error(
    "NEXT_PUBLIC_CONVEX_URL environment variable isn’t set. " +
    "Please add it to your .env.local file or deployment environment."
  );
}
const convex = new ConvexReactClient(convexUrl, { unsavedChangesWarning: false });

/** The browser asks before a page is left with a save on its way, never while signing out. */
function SaveGuard() {
  const { isSigningOut } = useAuthContext();
  useEffect(() => {
    if (isSigningOut) return;
    const ask = (e: BeforeUnloadEvent) => {
      if (isSaving(convex.connectionState())) e.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isSigningOut]);
  return null;
}

/**
 * Convex + Auth providers, only used in auth/authenticated layouts.
 * Public pages skip this entirely, avoiding Convex WebSocket + auth overhead.
 */
export function ConvexProviders({ children }: { children: ReactNode }) {
  return (
    <ConvexAuthNextjsProvider client={convex}>
      <AuthProvider>
        <SaveGuard />
        <PageContextProvider>{children}</PageContextProvider>
      </AuthProvider>
    </ConvexAuthNextjsProvider>
  );
}
