import { v } from "convex/values";

/**
 * Where a review was asked for, carried on the review form's link (`?from=`) and kept with the review, so the admin
 * page says which asks bring reviews (Dec 9 2026). A value outside the list is dropped, never stored.
 */
export const REVIEW_VIAS = ["welcome-email", "congrats-email", "alert-email", "weekly-email", "app", "telegram", "home"] as const;
export type ReviewVia = (typeof REVIEW_VIAS)[number];

/** What the admin page calls each. */
export const REVIEW_VIA_LABEL: Record<ReviewVia, string> = {
  "welcome-email": "Welcome email",
  "congrats-email": "Congratulations reply",
  "alert-email": "Alert email",
  "weekly-email": "Weekly email",
  app: "The app",
  telegram: "Telegram",
  home: "Homepage",
};

export const reviewViaValidator = v.union(...REVIEW_VIAS.map((s) => v.literal(s)));

/** A source from a link or a request, or undefined when it isn't one of ours. */
export function reviewViaOf(raw: unknown): ReviewVia | undefined {
  return typeof raw === "string" && (REVIEW_VIAS as readonly string[]).includes(raw) ? (raw as ReviewVia) : undefined;
}
