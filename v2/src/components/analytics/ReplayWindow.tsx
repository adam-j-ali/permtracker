"use client";

import { useEffect } from "react";

import { analytics } from "@/lib/analytics";
import { easternDay } from "@convex/lib/time";
import { inReplayWindow } from "@/lib/replayWindow";

/**
 * Mounted in the signed-in app's layout only: inside the replay window (Dec 14 to Dec 27 2026), it starts a masked
 * session replay for the page load and stops it when the person leaves the app. Public pages and the sign-up page
 * never mount it.
 */
export function ReplayWindow(): null {
  useEffect(() => {
    // Eastern days, as the Privacy Policy states the window.
    if (!inReplayWindow(easternDay())) return;
    analytics.startReplay();
    // Leaving the signed-in app (sign-out included) unmounts this layout: the recording stops with it.
    return () => analytics.stopReplay();
  }, []);
  return null;
}
