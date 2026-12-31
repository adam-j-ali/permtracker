"use node";

import * as webpush from "web-push";

/** Gives web-push the site's keys; false where they aren't set, so a sweep sends nothing. */
export function vapidReady(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails("mailto:support@permtracker.app", pub, priv);
  return true;
}
