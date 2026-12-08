"use client";

import { BrowserPushAlert } from "./BrowserPushAlert";

/**
 * A browser notification when a new visa bulletin is out, saying what it did to this line
 * (convex/bulletinPushAlerts.ts). `category` and `country` are the archive's keys ("EB2", "india").
 */
export function BulletinPushAlert({ category, country, className }: { category: string; country: string; className?: string }) {
  return (
    <BrowserPushAlert
      subscribePath="/bulletin-alert/push"
      stopPath="/bulletin-alert/push/stop"
      fields={{ category, country }}
      summary="Or a browser notification when this line moves"
      explanation="No email and no account. When a visa bulletin moves this line's cutoff, this browser gets one notification saying where it moved. A bulletin that leaves it where it was sends nothing. Turn it off here or in the browser's settings."
      onMessage="This browser will be notified when a visa bulletin moves this line."
      className={className}
    />
  );
}
