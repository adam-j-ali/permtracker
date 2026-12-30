"use client";

import { useSyncExternalStore } from "react";

import { openedInsideApp } from "@/lib/pwa/installGuide";

const never = () => () => {};

/**
 * For a page opened inside another app (Facebook, WeChat, Telegram): its own browser holds no sign-in at USCIS, so the
 * answers there come back empty. Nothing on the server and in a real browser.
 */
export function InsideAppLine() {
  const inside = useSyncExternalStore(never, () => openedInsideApp(navigator.userAgent), () => false);
  if (!inside) return null;
  return (
    <p className="mt-3 border-2 border-l-8 border-foreground border-l-data-warn bg-tint p-3 text-base">
      This page is open inside another app, where you aren&apos;t signed in to USCIS. Open it in Safari or Chrome first: tap the app&apos;s menu, then Open in browser.
    </p>
  );
}
