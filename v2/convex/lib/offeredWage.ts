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

/** "$98,500.50", and no cents on a whole dollar. */
export const dollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** The warning beside an offer that's under the prevailing wage, or null. */
export function offeredWageWarning(c: Held & { pwdWageAmount?: number | null }): string | null {
  const short = offeredWageShort(c);
  return short === null ? null : `${dollars(short)} a year under the prevailing wage. A PERM's offered wage has to equal or exceed it.`;
}

/**
 * The two wages side by side for a person's own case: each a year, and how far the offer is above or under the
 * prevailing wage. Null unless both are real amounts, so nothing is said of one alone.
 */
export function wagesBeside(c: object): { offered: string; prevailing: string; under: boolean; verdict: string } | null {
  const { offeredWageAmount: offered, pwdWageAmount: prevailing } = c as { offeredWageAmount?: unknown; pwdWageAmount?: unknown };
  const real = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
  if (!real(offered) || !real(prevailing)) return null;
  const gap = Math.round((offered - prevailing) * 100) / 100;
  return {
    offered: dollars(offered),
    prevailing: dollars(prevailing),
    under: gap < 0,
    verdict: gap === 0 ? "The offer equals DOL's wage." : `The offer is ${dollars(Math.abs(gap))} a year ${gap > 0 ? "above" : "under"} DOL's wage.`,
  };
}
