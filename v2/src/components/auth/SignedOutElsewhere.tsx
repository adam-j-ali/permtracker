"use client";

import { useAuthToken } from "@convex-dev/auth/react";
import { useEffect, useRef } from "react";

import { currentPage, loginHrefFor } from "@/lib/auth/returnTo";
import { useAuthContext } from "@/lib/contexts/AuthContext";

/**
 * A tab whose session ended somewhere else (signed out in another tab, or a password reset on another device) goes to
 * sign-in and comes back to the same page. Without it the queries answered as for a stranger, so an open case turned
 * into "Case not found" and a save failed with no reason. The sign-out is read as the idle one: a half-entered case
 * stays in this tab for the same account (lib/forms/caseDraft.ts). Convex Auth drops the token only once the session is
 * truly over; a refresh that fails on the network throws and keeps it.
 */
export function SignedOutElsewhere() {
  const signedIn = Boolean(useAuthToken());
  const { isSigningOut, beginSignOut } = useAuthContext();
  const wasIn = useRef(false);
  const leaving = useRef(false);

  useEffect(() => {
    // This tab's own sign-out says where it goes next.
    if (isSigningOut) leaving.current = true;
    if (signedIn) {
      wasIn.current = true;
      if (!isSigningOut) leaving.current = false;
      return;
    }
    if (!wasIn.current || leaving.current) return;
    leaving.current = true;
    beginSignOut("idle");
    // A full load, so nothing of the account stays in memory.
    window.location.href = loginHrefFor(currentPage(), { expired: "1" });
  }, [signedIn, isSigningOut, beginSignOut]);

  return null;
}
