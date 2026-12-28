"use client";

import { useState, useSyncExternalStore } from "react";

import type { InviteKeyPrefix } from "@convex/lib/inviteKeys";
import { takeInviteKey } from "@/lib/inviteKeyCarry";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** What's after the `#` of an invitation's page, or "" when nothing is. Null on the server, which never sees it. */
export function useInviteKey(prefix: InviteKeyPrefix): string | null {
  // Back from sign-in: the key the sign-in page kept for this tab goes back after the `#` before the first read
  // (src/lib/inviteKeyCarry.ts).
  useState(() => {
    if (typeof window !== "undefined" && !window.location.hash) {
      const kept = takeInviteKey(prefix);
      if (kept) window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${kept}`);
    }
    return null;
  });
  return useSyncExternalStore(
    subscribe,
    () => window.location.hash.slice(1),
    () => null,
  );
}
