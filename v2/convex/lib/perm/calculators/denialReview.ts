import { addDays, parseISO, format } from 'date-fns';
import { DENIAL_REVIEW_DAYS } from '../constants';
import { holdsPermNumber } from '../../dolCaseNumber';

/**
 * What can follow an ETA 9089 denial, and by when.
 *
 * DOL's Final Determination letter denies the application. Within 30 calendar
 * days of the letter's date the employer may ask for ONE of: reconsideration by
 * the Certifying Officer (20 CFR 656.24(g)) or review by BALCA (656.26). If the
 * Certifying Officer reconsiders and upholds the denial, the employer has 30
 * days from that notice to ask BALCA; nothing is forwarded on its own (DOL's
 * PERM FAQ Round 14, question 3). With no request in time the denial is final
 * (656.24(e)), and a new application may be filed.
 *
 * A certification date ends the path whatever came before it: a denial that
 * reconsideration or BALCA reversed leaves both dates on the case, and the
 * certification is the one that counts.
 *
 * @module
 */

/** The denial path's dates, as a case holds them. */
export interface DenialReviewInput {
  eta9089CertificationDate?: string | null;
  /** The date on DOL's Final Determination letter. */
  eta9089DenialDate?: string | null;
  /** When the employer asked the Certifying Officer to reconsider. */
  eta9089ReconsiderationDate?: string | null;
  /** The date on the Certifying Officer's notice upholding the denial. */
  eta9089ReconsiderationDeniedDate?: string | null;
  /** When the employer asked BALCA to review the denial. */
  eta9089BalcaRequestDate?: string | null;
  /** The date on BALCA's decision (../../laterDecisions.ts). */
  eta9089BalcaDecisionDate?: string | null;
}

/**
 * Where a denied case stands:
 * - "request-review": nothing asked yet; reconsideration or BALCA, by denial + 30
 * - "reconsidering": reconsideration asked, the Certifying Officer hasn't answered
 * - "request-balca": reconsideration upheld the denial; BALCA, by notice + 30
 * - "at-balca": BALCA review asked
 * - "balca-decided": BALCA decided and the case holds no certification: it kept the denial, told DOL to certify, or sent
 *   the case to a hearing (20 CFR 656.27(c)), and the day alone doesn't say which
 */
export type DenialReviewStep = 'request-review' | 'reconsidering' | 'request-balca' | 'at-balca' | 'balca-decided';

/** The denied case's step, or null when the ETA 9089 isn't denied (or was certified). */
export function denialReviewStep(input: DenialReviewInput): DenialReviewStep | null {
  if (!input.eta9089DenialDate || input.eta9089CertificationDate) return null;
  if (input.eta9089BalcaRequestDate) return input.eta9089BalcaDecisionDate ? 'balca-decided' : 'at-balca';
  if (input.eta9089ReconsiderationDeniedDate) return 'request-balca';
  if (input.eta9089ReconsiderationDate) return 'reconsidering';
  return 'request-review';
}

/** What a case at "balca-decided" is asked for: the day alone doesn't say what the Board ordered. */
export const BALCA_DECIDED =
  "BALCA has decided. If DOL certified the case after it, add the certification date. If BALCA kept the denial, that was the last step at DOL";

/**
 * Where DOL's own live record puts a denied case, by its status word: an appeal it lists, its notice keeping the denial
 * (NORD ISSUED), the Board's decision, or a certification that reversed the denial. The status is the DOL case number
 * box's own, so only a PERM number in that box counts (dolCaseNumber.ts certifiedByDol). It carries no day: a deadline
 * can end on it and is never counted from it.
 */
export type DolReviewStanding = Exclude<DenialReviewStep, 'request-review' | 'balca-decided'> | 'over' | 'certified';

export interface DolReviewInput {
  caseNumber?: string | null;
  liveStatus?: string | null;
  /** The standing itself, where a page or the calendar was handed it in place of the status. */
  dolReview?: DolReviewStanding | null;
}

export function dolReviewStanding(c: DolReviewInput): DolReviewStanding | null {
  if (c.dolReview) return c.dolReview;
  if (typeof c.liveStatus !== 'string' || !holdsPermNumber({ caseNumber: c.caseNumber })) return null;
  const status = c.liveStatus.trim().toUpperCase().replace(/\s+/g, ' ');
  if (status.startsWith('RECONSIDERATION APPEALS')) return 'reconsidering';
  if (status === 'NORD ISSUED') return 'request-balca';
  if (status === 'REQUEST FOR REVIEW' || status.startsWith('BALCA APPEALS')) return 'at-balca';
  if (status.startsWith('DENIED - BALCA')) return 'over';
  if (status === 'CERTIFIED' || status === 'CERTIFIED - EXPIRED') return 'certified';
  return null;
}

/** The standing as a field, only for a denied case DOL's record places: what the calendar and the deadline rules carry. */
export function dolReviewOf(c: DenialReviewInput & DolReviewInput): { dolReview?: DolReviewStanding } {
  const dolReview = c.eta9089DenialDate ? dolReviewStanding(c) : null;
  return dolReview ? { dolReview } : {};
}

const ALONG = ['request-review', 'reconsidering', 'request-balca', 'at-balca', 'balca-decided', 'over', 'certified'] as const;

/**
 * Where the denial stands now: the case's own dates or DOL's record, whichever is further along, since either can trail
 * the other. Null when neither shows a denial or an appeal, or the case holds its certification. "certified" comes back
 * only for a case holding a denial.
 */
export function denialStanding(c: DenialReviewInput & DolReviewInput): DenialReviewStep | 'over' | 'certified' | null {
  if (c.eta9089CertificationDate) return null;
  const own = denialReviewStep(c);
  const dol = dolReviewStanding(c);
  if (!own) return dol === 'certified' ? null : dol;
  return dol && ALONG.indexOf(dol) > ALONG.indexOf(own) ? dol : own;
}

function plusReviewDays(isoDate: string): string {
  return format(addDays(parseISO(isoDate), DENIAL_REVIEW_DAYS), 'yyyy-MM-dd');
}

/**
 * The last day to ask for reconsideration or BALCA review: the denial
 * letter's date + 30 calendar days.
 *
 * @example
 * calculateDenialReviewDeadline('2026-03-02') // '2026-04-01'
 */
export function calculateDenialReviewDeadline(denialDate: string): string {
  return plusReviewDays(denialDate);
}

/**
 * The last day to ask BALCA after reconsideration upheld the denial: the
 * Certifying Officer's notice date + 30 calendar days.
 */
export function calculateBalcaRequestDeadline(reconsiderationDeniedDate: string): string {
  return plusReviewDays(reconsiderationDeniedDate);
}

/** The deadline the case's step sets, or null when it sets none, or when DOL's record shows the case past it. */
export function denialReviewDeadline(
  input: DenialReviewInput & DolReviewInput,
): { kind: 'review' | 'balca'; date: string } | null {
  const step = denialStanding(input);
  if (step === 'request-review' && input.eta9089DenialDate) {
    return { kind: 'review', date: calculateDenialReviewDeadline(input.eta9089DenialDate) };
  }
  if (step === 'request-balca' && input.eta9089ReconsiderationDeniedDate) {
    return { kind: 'balca', date: calculateBalcaRequestDeadline(input.eta9089ReconsiderationDeniedDate) };
  }
  return null;
}
