"use client";

import { useEffect } from "react";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { setUser } from "@/lib/sentry";

/**
 * Sets Sentry user context when authenticated.
 * Clears it on sign-out. Mount once inside the authenticated layout.
 */
export function SentryUserContext(): null {
  const user = useQuery(api.users.currentUser);

  useEffect(() => {
    if (user) {
      // The account's id only: its address and name stay out of Sentry (src/lib/sentryRedact.ts).
      setUser({ id: user._id });
    } else {
      setUser(null);
    }
  }, [user]);

  return null;
}
