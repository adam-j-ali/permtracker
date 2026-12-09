/**
 * AC21 on an H-1B case: whether the H-1B can go past its six years, read from the same person's employment-based
 * green card case in the same account. The rules are 8 CFR 214.2(h)(13)(iii)(D) and (E), as ac21Extensions applies
 * them (calculators/h1b.ts): one year at a time once 365 days have passed since the PERM or, with no PERM, the I-140
 * was filed; three years at a time with an approved I-140 while the priority date isn't current.
 *
 * The same person is the same identifier, compared without case or the spaces around it (personKey); a case that names
 * nobody pairs with nothing. A family-based case doesn't count (AC21 reads a labor certification or an employment-based
 * petition), nor a sample, nor a case that's closed or complete. Whether the priority date is current comes in from
 * the caller: when it can't be read, the three-year route is named with its condition, never guessed.
 */

import { personKey } from "../caseLabel";
import { daysBetween } from "../time";
import { ac21Extensions, calendarDay } from "./calculators/h1b";
import { isFamilyBased, type CaseBasis } from "./greenCard";
import { isCaseOpen } from "./statusTypes";
import { caseTypeOf, type CaseType } from "./workVisa";

/** What the reading needs from a case, and what decides whether it's the one to read. */
export interface Ac21Candidate {
  caseType?: CaseType | null;
  caseBasis?: CaseBasis | null;
  caseStatus: string;
  isSample?: boolean | null;
  beneficiaryIdentifier?: string | null;
  eta9089FilingDate?: string | null;
  i140FilingDate?: string | null;
  i140ApprovalDate?: string | null;
}

/** A day the case holds, once it's a real calendar day; anything else is no day. */
function realDay(iso: string | null | undefined): string | undefined {
  if (!iso) return undefined;
  try {
    calendarDay(iso, "date");
    return iso;
  } catch {
    return undefined;
  }
}

/** The case's first filing: the PERM's or the I-140's, whichever came first. */
function firstFiling(c: Pick<Ac21Candidate, "eta9089FilingDate" | "i140FilingDate">): string | undefined {
  const days = [realDay(c.eta9089FilingDate), realDay(c.i140FilingDate)].filter((d): d is string => !!d);
  return days.sort()[0];
}

/**
 * The person's green card case an H-1B case reads, or null. A case with an approved I-140 opens both routes, so it
 * comes first; then the one filed first, since its 365 days run out soonest; then the order given.
 */
export function pickAc21Source<C extends Ac21Candidate>(person: string | null | undefined, cases: readonly C[]): C | null {
  const key = personKey(person);
  if (!key) return null;
  const rank = (c: C) => [realDay(c.i140ApprovalDate) ? 0 : 1, firstFiling(c) ?? "9999-12-31"] as const;
  let best: C | null = null;
  for (const c of cases) {
    if (caseTypeOf({ caseType: c.caseType ?? undefined }) !== "green-card") continue;
    if (isFamilyBased(c) || c.isSample === true || !isCaseOpen(c)) continue;
    if (personKey(c.beneficiaryIdentifier) !== key) continue;
    if (!best) {
      best = c;
      continue;
    }
    const [approved, filed] = rank(c);
    const [bestApproved, bestFiled] = rank(best);
    if (approved < bestApproved || (approved === bestApproved && filed < bestFiled)) best = c;
  }
  return best;
}

export type Ac21Basis = "perm" | "i140";

export type Ac21OneYear =
  | { state: "open"; from: string; basis: Ac21Basis; filed: string }
  | { state: "later"; from: string; basis: Ac21Basis; filed: string; daysUntil: number }
  | { state: "needs-filing" };

export type Ac21ThreeYear =
  | { state: "open"; approved: string }
  | { state: "line-current"; approved: string }
  | { state: "if-not-current"; approved: string }
  | { state: "needs-approval" };

export interface Ac21Reading {
  oneYear: Ac21OneYear;
  threeYear: Ac21ThreeYear;
}

/**
 * Both routes for the green card case's dates, on the reader's day. `lineCurrent` is whether the priority date is
 * current on the Final Action chart, or null when that couldn't be read.
 */
export function ac21Reading(
  source: Pick<Ac21Candidate, "eta9089FilingDate" | "i140FilingDate" | "i140ApprovalDate">,
  today: string,
  lineCurrent: boolean | null,
): Ac21Reading {
  const permFiled = realDay(source.eta9089FilingDate);
  const i140Filed = realDay(source.i140FilingDate);
  const approved = realDay(source.i140ApprovalDate);
  const routes = ac21Extensions({ permFiled, i140Filed, i140Approved: approved, lineCurrent: lineCurrent ?? undefined, today });

  let oneYear: Ac21OneYear = { state: "needs-filing" };
  if (routes.oneYear) {
    const { from, basis } = routes.oneYear;
    const filed = (basis === "perm" ? permFiled : i140Filed)!;
    oneYear = from <= today ? { state: "open", from, basis, filed } : { state: "later", from, basis, filed, daysUntil: daysBetween(today, from) };
  }

  let threeYear: Ac21ThreeYear = { state: "needs-approval" };
  if (approved) {
    if (routes.threeYear) threeYear = { state: "open", approved };
    else threeYear = lineCurrent === true ? { state: "line-current", approved } : { state: "if-not-current", approved };
  }
  return { oneYear, threeYear };
}
