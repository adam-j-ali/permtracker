/**
 * A PERM's deadlines as the person waiting on the case reads them: the last day for a step their employer takes, never
 * an order to take it. Read by their home, their calendar and the copy in Google's. A kind not here is worded the same
 * for both sides (DEADLINE_LABELS). The words of that day's reminder are here too: its email, its notification and the
 * phone's push all read them.
 */
import { FILING_WINDOW_WAIT_DAYS, JOB_ORDER_MIN_DAYS, NOTICE_MIN_BUSINESS_DAYS } from "../constants";
import { JOURNAL_AD_NAME, shortAdName } from "../recruitment/adChoices";
import type { DeadlineType } from "./types";

export const OWN_CASE_DEADLINE_LABELS = {
  pwd_expiration: "Last day the wage determination is valid",
  job_order_start_deadline: "Last day to start the job order",
  notice_of_filing_start_deadline: "Last day to post the notice of filing",
  first_sunday_ad_deadline: "Last day for the first Sunday ad",
  second_sunday_ad_deadline: "Last day for the second Sunday ad",
  recruitment_window_closes: "Last day to finish recruitment",
  filing_window_opens: "First day to file the PERM",
  filing_window_closes: "Last day to file the PERM",
  pwd_rfi_due: "Last day for your employer to answer DOL on the wage request",
  rfi_due: "Last day for your employer to answer DOL",
  audit_answer_due: "Last day for your employer to answer DOL's audit",
  denial_review_due: "Last day to ask DOL or BALCA to review the denial",
  balca_request_due: "Last day to ask BALCA to review the denial",
} as const satisfies Partial<Record<DeadlineType, string>>;

/** A deadline's words on the waiting side, from its kind, the label it carries and the ad's name where that changed. */
export function ownCaseDeadlineLabel(type: string, label: string, adName?: string): string {
  if (adName) return `Last day for the ${shortAdName(adName).toLowerCase()}`;
  return (OWN_CASE_DEADLINE_LABELS as Partial<Record<string, string>>)[type] ?? label;
}

/** What one of those days asks of the employer, after "for your employer to", and what it is for someone new to it. */
interface ReminderWords {
  step: string;
  what: string;
}

const OWN_CASE_REMINDERS: Record<keyof typeof OWN_CASE_DEADLINE_LABELS, ReminderWords> = {
  pwd_expiration: { step: "start recruitment or file your PERM", what: "The wage DOL set for your job stops being valid after that day." },
  job_order_start_deadline: { step: "start the job order", what: `The job order is the job's listing with the state's job bank, and it has to stay up for at least ${JOB_ORDER_MIN_DAYS} days.` },
  notice_of_filing_start_deadline: { step: "post the notice of filing", what: `The notice of filing tells people at the workplace about the PERM, and it has to stay up for ${NOTICE_MIN_BUSINESS_DAYS} business days in a row.` },
  first_sunday_ad_deadline: { step: "run the first Sunday ad", what: "The job has to be advertised in a newspaper on two different Sundays, and this is the first." },
  second_sunday_ad_deadline: { step: "run the second Sunday ad", what: "The job has to be advertised in a newspaper on two different Sundays, and this is the second." },
  recruitment_window_closes: { step: "finish recruitment", what: `Nearly all of the recruitment has to be over ${FILING_WINDOW_WAIT_DAYS} days before the PERM is filed, so it has a last day of its own.` },
  filing_window_opens: { step: "file your PERM", what: `By the days on your case, recruitment is over, and the ${FILING_WINDOW_WAIT_DAYS}-day wait after it ends that day.` },
  filing_window_closes: { step: "file your PERM", what: "After that day, your employer may have to do the recruitment again." },
  pwd_rfi_due: { step: "answer DOL on the wage request", what: "DOL asked a question before it sets the wage for your job." },
  rfi_due: { step: "answer DOL", what: "DOL asked for more information about your PERM." },
  audit_answer_due: { step: "answer DOL's audit", what: "DOL is auditing your PERM and asked for the records behind it." },
  denial_review_due: { step: "ask DOL or BALCA to review the denial", what: "DOL denied your PERM, and your employer can ask for another look until that day." },
  balca_request_due: { step: "ask BALCA to review the denial", what: "DOL looked again and kept its denial. BALCA, a panel of DOL judges, can still review it." },
};

const JOURNAL_AD_REMINDER: ReminderWords = { step: "run the journal ad", what: "An ad in a professional journal is taking the place of the second Sunday ad." };

/** The reminder's words for an ad the case's choices renamed: a journal's, or a paper with no Sunday edition. */
function adReminder(adName: string): ReminderWords {
  if (adName === JOURNAL_AD_NAME) return JOURNAL_AD_REMINDER;
  return {
    step: `run the ${adName.toLowerCase()}`,
    what: "The area has no Sunday newspaper, so the ad runs in the edition with the widest circulation there.",
  };
}

export interface OwnCaseReminder {
  /** The notification's title and the email's subject. */
  title: string;
  /** What the day is. */
  note: string;
  /** Who does it, and what the person's own case needs from them. */
  close: string;
}

/** The reminder for one of those days, `daysUntil` it (below zero once it has passed), or null for a kind not here. */
export function ownCaseReminder(type: string | undefined, daysUntil: number, adName?: string): OwnCaseReminder | null {
  const words = adName ? adReminder(adName) : (OWN_CASE_REMINDERS as Partial<Record<string, ReminderWords>>)[type ?? ""];
  if (!words) return null;
  if (type === "filing_window_opens") {
    const can = `your employer can ${words.step}`;
    return {
      title: daysUntil > 1 ? `${daysUntil} days until ${can}` : `${daysUntil === 1 ? "Tomorrow" : "Today"} is the first day ${can}`,
      note: words.what,
      close: "Your employer or its law firm files it, and they can tell you which day they plan to.",
    };
  }
  const step = `for your employer to ${words.step}`;
  if (daysUntil < 0) {
    return {
      title: daysUntil === -1 ? `Yesterday was the last day ${step}` : `The last day ${step} was ${-daysUntil} days ago`,
      note: words.what,
      close: "If it was done in time, add the day to your case. If it wasn't, or you're not sure, your employer or its law firm can say what comes next.",
    };
  }
  return {
    title: daysUntil > 1 ? `${daysUntil} days left ${step}` : `${daysUntil === 1 ? "Tomorrow" : "Today"} is the last day ${step}`,
    note: words.what,
    close: "Your employer or its law firm handles this part. Once a step is done, add its day to your case and we'll stop reminding you about it.",
  };
}

/** The day itself inside that reminder's notification: "the last day is January 4, 2027". */
export function ownCaseReminderDay(type: string | undefined, daysUntil: number, day: string): string {
  return `the ${type === "filing_window_opens" ? "first" : "last"} day ${daysUntil < 0 ? "was" : "is"} ${day}`;
}
