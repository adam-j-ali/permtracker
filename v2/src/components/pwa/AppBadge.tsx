"use client";

import { useEffect } from "react";
import { useQuery } from "convex/react";

import { isLeaving } from "@/lib/auth/leaving";
import { api } from "@convex/_generated/api";

/**
 * The count of unread notices on the installed app's icon, where the browser can draw one (Chrome and Edge on Windows
 * and Mac, Safari's web apps on iPhone once notifications are allowed). A number and nothing else. Cleared at sign-out,
 * so it doesn't stay on the icon for whoever picks the device up. It follows the app while it's open; a push received
 * while it's closed leaves the number as it was.
 */
export function AppBadge() {
  const count = useQuery(api.notifications.getUnreadCount);

  useEffect(() => {
    if (count === undefined || !("setAppBadge" in navigator)) return;
    // Refused (no notification permission on iPhone) or not installed: the bell in the header still has the count.
    (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {});
  }, [count]);

  useEffect(
    () => () => {
      if (isLeaving() && "clearAppBadge" in navigator) navigator.clearAppBadge().catch(() => {});
    },
    [],
  );

  return null;
}
