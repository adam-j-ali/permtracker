import { comparableWage, wageNote } from "@/lib/wageFormat";

/** An LCA's place and pay, from DOL's quarterly file: its live record never says either. */
export interface LcaPay {
  city: string | null;
  county: string | null;
  state: string | null;
  /** What the employer offers, with the pay period DOL printed. */
  wage: number | null;
  wageUnit: string | null;
  /** The usual pay for the job in that place, which the offer can't be below, with its own period and level (I to IV). */
  prevailing: number | null;
  prevailingUnit: string | null;
  level: string | null;
}

/** How far the offer is above the prevailing wage, in whole percent; null when either can't be compared as yearly pay. */
export function offerAbove(p: Pick<LcaPay, "wage" | "wageUnit" | "prevailing" | "prevailingUnit">): number | null {
  if (!p.wageUnit || !p.prevailingUnit || wageNote(p.wage, p.wageUnit) || wageNote(p.prevailing, p.prevailingUnit)) return null;
  const offer = comparableWage(p.wage, p.wageUnit);
  const usual = comparableWage(p.prevailing, p.prevailingUnit);
  return offer && usual && offer >= usual ? Math.round((offer / usual - 1) * 100) : null;
}
