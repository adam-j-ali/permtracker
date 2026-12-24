/**
 * What each app costs, as a figure: read from the tracker's own price line (rivals.ts), never beyond it. A test holds
 * every amount here to that line's words. `monthly` is its cheapest plan by the month; `once` a one-time purchase;
 * `none` has no paid plan (tips don't count); `unposted` has paid parts with no price, or no period, on what we read.
 */
export type Plan = { kind: "monthly" | "once"; amount: number } | { kind: "none" } | { kind: "unposted" };

export const PLANS: Readonly<Record<string, Plan>> = {
  permtracker: { kind: "none" },
  lawfully: { kind: "unposted" },
  casetracker: { kind: "monthly", amount: 4.99 },
  casestatusapi: { kind: "monthly", amount: 7.99 },
  trackpetition: { kind: "monthly", amount: 4.99 },
  trackmyvisa: { kind: "monthly", amount: 4.99 },
  mycaseshub: { kind: "monthly", amount: 5.99 },
  trackmyi140: { kind: "monthly", amount: 4.99 },
  immivision: { kind: "unposted" },
  inmigreat: { kind: "monthly", amount: 6.99 },
  migraconnect: { kind: "monthly", amount: 1.99 },
  casesignal: { kind: "once", amount: 1.99 },
  summi: { kind: "unposted" },
  "uscis-status-tracker": { kind: "once", amount: 5.99 },
  "uscis-cases-tracker": { kind: "none" },
  immigratus: { kind: "unposted" },
  "1point3acres": { kind: "none" },
  micaso: { kind: "monthly", amount: 5.99 },
  migrausa: { kind: "monthly", amount: 3.99 },
  visalytics: { kind: "monthly", amount: 5 },
};

export const money = (n: number): string => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** The price in a few words, for a card. */
export function planWords(slug: string): string {
  const p = PLANS[slug];
  if (p?.kind === "monthly") return `Free, plans from ${money(p.amount)} a month`;
  if (p?.kind === "once") return `Free, ${money(p.amount)} once for more`;
  return p?.kind === "none" ? "Free" : "Free, with paid extras";
}
