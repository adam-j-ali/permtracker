/**
 * The asylum work permit clock: when an asylum applicant may file Form I-765 and when a card can be issued, from the
 * days on the clock. Pure, so the calculator and its test share it. The sources were read on Dec 7 2026 and are kept,
 * word for word, in ~/.claude/explanations/20261207_asylum_clock/ (outside the repository):
 *
 * - 8 CFR 208.7(a)(1)(i): the application "shall be submitted no earlier than 150 days after the date on which a
 *   complete asylum application ... has been received"; (a)(1)(ii): on notice of a recommended approval the applicant
 *   "may apply for employment authorization"; (a)(1)(v): USCIS "shall have 30 days from the date of filing of the
 *   application for employment authorization to grant or deny that application, except that no employment
 *   authorization shall be issued to an asylum applicant prior to the expiration of the 180-day period following the
 *   filing of the asylum application"; (a)(2): "Any delay requested or caused by the applicant shall not be counted".
 * - The 2020 rules that would have made it 365 days were vacated (Asylumworks v. Mayorkas, Feb 7 2022; 87 FR 57795).
 *   A 365-day wait was proposed again on Feb 23 2026 (91 FR 8616) and isn't final: the page says so.
 * - The annual asylum fee (91 FR 22952, Apr 29 2026): applications pending all of fiscal year 2025 owe it each
 *   September 30; one filed after October 1, 2024 owes it on each anniversary of filing once pending a year. Unpaid 30
 *   days after USCIS's fee notice, the rule has the application rejected (8 CFR 208.3(c)(6)). A court put that on hold
 *   on Aug 5 2026 (`FEE_PENALTIES_ON_HOLD`); the fee itself is still charged.
 *
 * Neither the regulation nor USCIS says "calendar days"; the clock counts calendar days, the plain reading, and the
 * page says so. Who stopped the clock, and for how long, only USCIS's Case Status Online or the immigration court's
 * line knows: a count a person reads there replaces counting from the filing day.
 */
import { dayFromNumber, dayNumber, daysBetween } from "@convex/lib/time";

export const ASYLUM_RULES = {
  /** 8 CFR 208.7(a)(1)(i). */
  applyAfterDays: 150,
  /** 8 CFR 208.7(a)(1)(v). */
  cardAfterDays: 180,
  /** 8 CFR 208.7(a)(1)(v): USCIS's time to decide the I-765 once filed. */
  decideWithinDays: 30,
  /** 8 CFR 208.3(c)(6): pay within this many days of the fee notice, or the application is rejected. */
  feeNoticeDays: 30,
  /** USCIS's work permit page (read Dec 22 2026): "file ... up to 180 days before your current EAD expires". */
  renewWithinDays: 180,
} as const;

/**
 * The annual asylum fee for fiscal year 2027 and the notice that set it (91 FR 62540, USCIS, Oct 1 2026). H.R. 1
 * adjusts it each year: a new year's figure replaces this one, with its notice.
 */
export const ANNUAL_FEE = { dollars: 105, fiscalYear: 2027, setOn: "2026-10-01", from: "2026-10-16" } as const;

/**
 * What the annual fee has been, with the day each amount began at USCIS and in the courts. USCIS: 90 FR 34511 (Jul 22
 * 2025), 90 FR 52693 (Nov 21 2025), 91 FR 62540 (Oct 1 2026). The courts: 91 FR 2561 (Jan 21 2026) and 91 FR 54211
 * (Aug 21 2026). H.R. 1 set the first $100 for fiscal year 2025. All read on Dec 26 2026.
 */
export const ANNUAL_FEE_HISTORY = [
  { amount: ANNUAL_FEE.dollars, uscis: ANNUAL_FEE.from, court: "2026-10-01" },
  { amount: 102, uscis: "2026-01-01", court: "2026-02-01" },
  { amount: 100, uscis: null, court: null },
] as const;

/** Where each fee is paid. Both pages read on Dec 26 2026. */
export const ANNUAL_FEE_PAY = {
  uscis: "https://my.uscis.gov/accounts/annual-asylum-fee/start/overview",
  court: "https://epay.eoir.justice.gov/",
} as const;

/** The day USCIS's page, its payment page and the courts' payment questions were last read. */
export const ANNUAL_FEE_READ = "2026-12-26";

/**
 * What happens when USCIS's fee goes unpaid, as it stands. Read on Dec 22 2026: the order itself (Venezuelan Association
 * of Massachusetts v. USCIS, 1:26-cv-13038, D. Mass., Aug 5 2026) "stays the implementation of" the "consequences for
 * failure to pay the Annual Asylum Fee ... until the Court issues a final ruling on the merits", for everyone, and leaves
 * the fee; the case was still open on Nov 30 2026. Read the case again before changing or relying on this.
 */
export const FEE_PENALTIES_ON_HOLD =
  "USCIS's rule rejects an application when the fee isn't paid. A federal court put that penalty on hold on August 5, 2026, " +
  "until it rules on the case. USCIS still charges the fee, so pay it on time.";

/**
 * The immigration courts' own annual fee. A judge set aside their memo and form order for it (Asylum Seeker Advocacy
 * Project v. EOIR, SAG-25-03299, D. Md., Sep 22 2026) without barring the charge; the opinion was read on Dec 22
 * 2026. That the courts still charge it is from the plaintiff's own page, updated Dec 11 2026 (its appeal was filed Nov 18).
 */
export const COURT_ANNUAL_FEE =
  "The immigration courts charge an annual asylum fee too. A judge set aside their rules for it on September 22, 2026, and " +
  "the courts may still charge it, so follow any notice or order your court sends, and ask a lawyer if you're unsure.";

/** The day fiscal year 2025 began: an application filed on or before it was pending all of that year. */
const FY2025_START = "2024-10-01";

export interface AsylumClockInput {
  /** The day the complete I-589 was received (USCIS) or filed or lodged (an immigration court). */
  filedOn: string;
  today: string;
  /** The days on the clock as USCIS's Case Status Online or the court's line gives them, while it runs. */
  daysSoFar?: number | null;
  /** The days on the clock when it stopped, as USCIS or the court gives them: the clock isn't running. */
  stoppedAt?: number | null;
  /** USCIS sent a notice of recommended approval: the I-765 may be filed at once. */
  recommendedApproval?: boolean;
}

export interface AsylumClockResult {
  error?: string;
  days: number;
  running: boolean;
  /** The first day the I-765 may be filed; null while the clock is stopped. */
  applyOn: string | null;
  /** The first day a card may be issued; null while the clock is stopped. */
  cardOn: string | null;
  daysToApply: number;
  daysToCard: number;
  canApplyNow: boolean;
}

const EMPTY: AsylumClockResult = {
  days: 0,
  running: false,
  applyOn: null,
  cardOn: null,
  daysToApply: ASYLUM_RULES.applyAfterDays,
  daysToCard: ASYLUM_RULES.cardAfterDays,
  canApplyNow: false,
};

function addDays(day: string, n: number): string {
  return dayFromNumber(dayNumber(day) + n);
}

export function asylumClock(input: AsylumClockInput): AsylumClockResult {
  const sinceFiling = daysBetween(input.filedOn, input.today);
  if (Number.isNaN(sinceFiling)) return { ...EMPTY, error: "The filing day isn't a real day." };
  if (sinceFiling < 0) return { ...EMPTY, error: "The filing day is after today." };
  const stopped = typeof input.stoppedAt === "number";
  const read = stopped ? input.stoppedAt : input.daysSoFar;
  if (typeof read === "number" && (read < 0 || !Number.isInteger(read))) {
    return { ...EMPTY, error: "The days on the clock are a whole number, 0 or more." };
  }
  if (typeof read === "number" && read > sinceFiling) {
    return { ...EMPTY, error: `That's more days than have passed since the filing day (${sinceFiling}).` };
  }
  const days = typeof read === "number" ? read : sinceFiling;
  const daysToApply = input.recommendedApproval ? 0 : Math.max(0, ASYLUM_RULES.applyAfterDays - days);
  const daysToCard = Math.max(0, ASYLUM_RULES.cardAfterDays - days);
  return {
    days,
    running: !stopped,
    applyOn: stopped && daysToApply > 0 ? null : addDays(input.today, daysToApply),
    cardOn: stopped && daysToCard > 0 ? null : addDays(input.today, daysToCard),
    daysToApply,
    daysToCard,
    canApplyNow: daysToApply === 0,
  };
}

/** The days a running clock reaches 150 and 180, the same day whichever day it's read on. */
export function clockDays(clock: AsylumClockResult, today: string): { applyOn: string; cardOn: string } {
  const on = (n: number) => addDays(today, n - clock.days);
  return { applyOn: on(ASYLUM_RULES.applyAfterDays), cardOn: on(ASYLUM_RULES.cardAfterDays) };
}

/** The first day USCIS suggests filing a renewal of a card that ends on `endsOn`, or null when that isn't a day. */
export function renewFrom(endsOn: string): string | null {
  return Number.isNaN(dayNumber(endsOn)) ? null : addDays(endsOn, -ASYLUM_RULES.renewWithinDays);
}

/** The next day the annual asylum fee falls due on or after `today`, for an application still pending. */
export function annualFeeDue(filedOn: string, today: string): string {
  const year = Number(today.slice(0, 4));
  if (daysBetween(filedOn, FY2025_START) >= 0) {
    // Pending all of fiscal year 2025: each September 30.
    const thisYear = `${year}-09-30`;
    return daysBetween(today, thisYear) >= 0 ? thisYear : `${year + 1}-09-30`;
  }
  // Filed after October 1, 2024: each anniversary of filing, once pending a year.
  const md = filedOn.slice(5);
  const firstDue = anniversary(Number(filedOn.slice(0, 4)) + 1, md);
  if (daysBetween(today, firstDue) >= 0) return firstDue;
  const thisYear = anniversary(year, md);
  return daysBetween(today, thisYear) >= 0 ? thisYear : anniversary(year + 1, md);
}

/**
 * The day the annual asylum fee last fell due, on or before `today`; null when it hasn't yet. The first days it fell due
 * were September 30, 2025, and for an application filed after October 1, 2024 its first anniversary.
 */
export function annualFeeLastDue(filedOn: string, today: string): string | null {
  const next = annualFeeDue(filedOn, today);
  if (next === today) return today;
  const year = Number(next.slice(0, 4)) - 1;
  if (daysBetween(filedOn, FY2025_START) >= 0) return year >= 2025 ? `${year}-09-30` : null;
  return year > Number(filedOn.slice(0, 4)) ? anniversary(year, filedOn.slice(5)) : null;
}

/** A filing day's anniversary in `year`: February 29 falls on February 28 in a year without it. */
function anniversary(year: number, md: string): string {
  const day = `${year}-${md}`;
  return md === "02-29" && Number.isNaN(dayNumber(day)) ? `${year}-02-28` : day;
}
