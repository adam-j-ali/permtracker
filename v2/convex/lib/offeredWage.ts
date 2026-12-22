/**
 * The wage the employer offers, a year, apart from the prevailing wage DOL set (`pwdWageAmount`). 20 CFR 656.10(c)(1)
 * has the employer attest that "the offered wage equals or exceeds the prevailing wage", so a case holding both says
 * when the offer is under it.
 *
 * Closed until the Privacy Policy names it. The switch is the Convex env var OFFERED_WAGE_OPEN; anything but "on" is
 * off. While off, every save refuses it (convex/cases.ts) and the pages ask myRoad.offeredWageOpen before offering it.
 * It's personal-only (perm/greenCard.ts PERSONAL_ONLY_FIELDS): never read by the assistant, a client's view of the case
 * or a public figure.
 *
 * @module
 */

export const OFFERED_WAGE_FIELDS = ["offeredWageAmount"] as const;

/** What a save that sends it is told while the switch is off. */
export const OFFERED_WAGE_CLOSED = "The offered wage can't be kept yet.";
export const OFFERED_WAGE_AMOUNT = "The offered wage is a yearly amount in dollars, above zero.";

/** Whether this deployment keeps it: only "on" opens it. Read from its env var, server side. */
export function offeredWageOpen(): boolean {
  return process.env.OFFERED_WAGE_OPEN === "on";
}

interface Held {
  offeredWageAmount?: number | null;
}

/** Why a save can't keep the wage it sends, or null: a clear, an absent field or the wage the case already holds is taken. */
export function offeredWageRefused(sent: Held, open: boolean, kept: Held = {}): string | null {
  const value = sent.offeredWageAmount;
  if (value === undefined || value === null || value === kept.offeredWageAmount) return null;
  if (!open) return OFFERED_WAGE_CLOSED;
  return Number.isFinite(value) && value > 0 && value < 100_000_000 ? null : OFFERED_WAGE_AMOUNT;
}

/** The wage when a save holds one, and nothing else. */
export function offeredWageOf(c: Held): { offeredWageAmount?: number } {
  return c.offeredWageAmount ? { offeredWageAmount: c.offeredWageAmount } : {};
}

/** How far the offer is under the prevailing wage, in dollars a year; null when it isn't, or either is missing. */
export function offeredWageShort(c: Held & { pwdWageAmount?: number | null }): number | null {
  if (!c.offeredWageAmount || !c.pwdWageAmount) return null;
  const short = Math.round((c.pwdWageAmount - c.offeredWageAmount) * 100) / 100;
  return short > 0 ? short : null;
}

const dollars = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** The warning beside an offer that's under the prevailing wage, or null. */
export function offeredWageWarning(c: Held & { pwdWageAmount?: number | null }): string | null {
  const short = offeredWageShort(c);
  return short === null ? null : `${dollars(short)} a year under the prevailing wage. A PERM's offered wage has to equal or exceed it.`;
}
