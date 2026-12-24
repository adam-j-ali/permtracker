/**
 * The last day to ask USCIS to look again at its own denial (a motion to reopen or reconsider, Form I-290B), counted
 * from the date on the decision.
 *
 * The rules, read on Tuesday, December 22 2026 (Cornell's copy of 8 CFR):
 *  - 8 CFR 103.5(a)(1)(i): "Any motion to reconsider an action by the Service filed by an applicant or petitioner must be
 *    filed within 30 days of the decision that the motion seeks to reconsider", and a motion to reopen the same, "except
 *    that failure to file before this period expires, may be excused" where "the delay was reasonable and was beyond the
 *    control of the applicant or petitioner".
 *  - 8 CFR 103.8(b): "the notice is served by mail, 3 days shall be added to the prescribed period."
 *  - 8 CFR 1.2, "Day": a period ending "on a Saturday, Sunday, or a legal holiday" runs "until the end of the next day
 *    which is not a Saturday, Sunday, or a legal holiday".
 *  - 8 CFR 245.2(a)(5)(ii), a denied I-485: "No appeal lies from the denial of an application by the director, but the
 *    applicant, if not an arriving alien, retains the right to renew his or her application in proceedings under 8 CFR
 *    part 240."
 *  - USCIS, "Questions and Answers: Appeals and Motions": "within 30 days from the date of the decision (not the date
 *    you received the decision) ... an extra 3 days is provided when your decision is mailed to you".
 */
import { USCIS_MAIL_DAYS, rfeResponseDeadline } from "./rfeDeadline";
import { isValidISODate } from "../dates/dateUtils";

export const MOTION_DAYS = 30;

export interface MotionDeadline {
  /** The last day when the decision was posted online or handed over. */
  due: string;
  /** The last day when USCIS mailed it. */
  dueIfMailed: string;
}

/**
 * Both last days for a decision's date; null for no date or one that isn't real. The count is a notice's own: a motion's
 * 30 days, unless the paper has another (an appeal of a revoked immigrant petition, deniedPetition.ts).
 */
export function motionDeadline(decidedOn: string | null | undefined, days: number = MOTION_DAYS): MotionDeadline | null {
  if (!isValidISODate(decidedOn)) return null;
  const last = (mailed: boolean) => rfeResponseDeadline({ noticeDate: decidedOn, responseDays: days, mailed }).due;
  return { due: last(false), dueIfMailed: last(true) };
}

export { USCIS_MAIL_DAYS as MOTION_MAIL_DAYS };
