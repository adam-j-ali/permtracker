/** The sign-up routes a follow form posts to (convex/http.ts), and the only ones /api/follow will forward to. */
export const FOLLOW_PATHS = [
  "/case-alert/subscribe",
  "/case-alert/subscribe-list",
  "/uscis-alert/subscribe",
  "/queue-alert/subscribe",
  "/bulletin-alert/subscribe",
  "/digest/subscribe",
  "/employer-alert/subscribe",
  "/block-alert/subscribe",
  "/month-alert/subscribe",
  "/posted-alert/subscribe",
  "/policy-alert/subscribe",
] as const;

export type FollowPath = (typeof FOLLOW_PATHS)[number];
