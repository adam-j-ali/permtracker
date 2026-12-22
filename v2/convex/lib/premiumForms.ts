/**
 * Premium processing on a form other than the I-140 (perm/calculators/casePremium.ts): an O-1, an H-1B and an H-2B
 * petition's I-129, and an OPT student's I-765. A case keeps one day for it, `premiumStartDate`: the day USCIS received
 * the I-907, or for the I-765 the day USCIS's premium clock started, which is when it had everything it needs.
 *
 * Closed until the Privacy Policy names it. Its lines name premium for the I-140 (the I-907's day, the day-of reminder,
 * the refund) and, on an O-1, whether premium was asked for; none names this day or a reminder on these forms. The
 * switch is the Convex env var PREMIUM_FORMS_OPEN, set with `npx convex env set PREMIUM_FORMS_OPEN on`; anything but
 * "on" is off. While off, every save refuses the day (convex/cases.ts), the pages ask myRoad.premiumFormsOpen before
 * offering it, and no premium email goes for a form other than the I-140 (convex/premiumReminders.ts). An O-1's clock
 * from its own filing shows on the person's own case either way.
 *
 * It's personal-only (perm/greenCard.ts PERSONAL_ONLY_FIELDS): never read by the assistant, a firm's client view or a
 * public figure.
 *
 * @module
 */

/** The one field, as the case keeps it. */
export const PREMIUM_START_FIELDS = ["premiumStartDate"] as const;
export type PremiumStartField = (typeof PREMIUM_START_FIELDS)[number];

/** What the day is called wherever a person reads it, by the form it's on. */
export const PREMIUM_START_LABELS = { "I-129": "I-907 received", "I-765": "Premium clock started" } as const;

/** What a save that sends it is told while the switch is off. */
export const PREMIUM_START_CLOSED = "The day premium processing started can't be kept on this kind of case yet.";
/** What a save that sends it on a kind without it is told. */
export const PREMIUM_START_KIND = "Only an H-1B, H-2B, O-1 or OPT case keeps the day premium processing started.";

/** Whether this deployment keeps the day and sends its reminders: only "on" opens it. Read from its env var, server side. */
export function premiumFormsOpen(): boolean {
  return process.env.PREMIUM_FORMS_OPEN === "on";
}

type Sent = Partial<Record<PremiumStartField, unknown>>;

/**
 * Why a save can't keep the day it sends, or null: a new value while the switch is off, or on a kind of case with no
 * such clock (`eligible` false). A clear (null or an empty string), an absent field, or the value the case already
 * holds (`kept`) is always taken: the case form sends every field it loaded back with each save.
 */
export function premiumStartRefused(
  sent: Sent,
  open: boolean,
  eligible: boolean,
  kept: Partial<Record<PremiumStartField, string | undefined>> = {},
): string | null {
  const value = sent.premiumStartDate;
  if (typeof value !== "string" || value === "" || value === kept.premiumStartDate) return null;
  if (!open) return PREMIUM_START_CLOSED;
  return eligible ? null : PREMIUM_START_KIND;
}

/** The day when a save holds one, and nothing else. */
export function premiumStartOf(c: { premiumStartDate?: string | null }): Partial<Record<PremiumStartField, string>> {
  return c.premiumStartDate ? { premiumStartDate: c.premiumStartDate } : {};
}
