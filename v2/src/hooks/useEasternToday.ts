"use client";

import { useSyncExternalStore } from "react";

import { easternDay } from "@/lib/time";

/** Asks again each minute and when the page comes back into view, so a tab left open overnight changes day. */
export function everyMinute(changed: () => void): () => void {
  const timer = setInterval(changed, 60_000);
  document.addEventListener("visibilitychange", changed);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", changed);
  };
}

/** The Eastern day by the reader's own clock; null in the server's HTML, which can be read on any later day. */
export function useEasternToday(): string | null {
  return useSyncExternalStore(everyMinute, () => easternDay(), () => null);
}
