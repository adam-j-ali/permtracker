import { addDays, addMonths, differenceInCalendarDays, format, isValid, parseISO } from "date-fns";

/**
 * When a ten-year green card can be renewed with Form I-90, read on Dec 22 2026 from:
 *
 *  - 8 CFR 264.5(b)(2) (eCFR, current to Dec 18 2026): a permanent resident applies for a replacement card "When the
 *    existing card will be expiring within six months".
 *  - USCIS, "Replace Your Green Card" (last updated Sep 12 2025): "Your Green Card is either expired or will expire
 *    within the next six months".
 *  - Form I-90 instructions, edition 01/20/25, Part 2, item 2.f: "If you use this reason, and your existing card will
 *    not expire within six months, your application may be denied."
 *
 * No source counts the six months in days, so they're calendar months, and the first day given is the first one from
 * which six months reach the card's date: a card ending August 31 opens on March 1, since six months from February 28
 * is August 28. A card that has expired is still renewed the same way, with no last day.
 *
 * A two-year card isn't renewed: its conditions come off in the 90 days before it expires (./conditionalResidence.ts).
 */

export const GREEN_CARD_RENEWAL_MONTHS = 6;

export interface GreenCardRenewalResult {
  /** The first day the card is within six months of expiring. */
  opens: string;
  expires: string;
  /** Where today sits: before the six months, in them, or past the card's date. */
  stage: "early" | "open" | "expired";
  /** Days until the first day, while it's ahead. */
  daysToOpen: number | null;
}

const iso = (d: Date) => format(d, "yyyy-MM-dd");

function day(name: string, v: string): Date {
  const d = parseISO(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !isValid(d) || iso(d) !== v) throw new Error(`${name}: expected a real date as YYYY-MM-DD, got ${JSON.stringify(v)}`);
  return d;
}

export function greenCardRenewalWindow(input: { cardExpires: string; today: string }): GreenCardRenewalResult {
  const expires = day("cardExpires", input.cardExpires);
  const today = day("today", input.today);
  let opens = addMonths(expires, -GREEN_CARD_RENEWAL_MONTHS);
  while (addMonths(opens, GREEN_CARD_RENEWAL_MONTHS) < expires) opens = addDays(opens, 1);
  const stage = today < opens ? "early" : today > expires ? "expired" : "open";
  return { opens: iso(opens), expires: input.cardExpires, stage, daysToOpen: stage === "early" ? differenceInCalendarDays(opens, today) : null };
}
