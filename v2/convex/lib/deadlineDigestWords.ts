/**
 * The words of the daily deadline email: its subject, the line under the
 * greeting, and the inbox preview. One place, so the subject and the body
 * can't disagree, and so a count of one gets a singular verb (it went out as
 * "1 PERM deadline need your attention" until Oct 11 2026).
 *
 * An immigration court hearing (lib/courtHearings.ts) isn't a PERM deadline:
 * an email of hearings alone says so, and one with both calls them case dates.
 * So does the weekly reminder to look at a visa status again (lib/visaLooks.ts), and the notice that the National Visa
 * Center has reached a case's day (lib/nvcDayNotice.ts) and the notices about a person's own case (lib/caseNotices.ts).
 */
import { CASE_NOTICE_WORDS, caseNoticeOfLabel } from "./caseNoticeWords";
import { HEARING_REMINDER_LABEL } from "./courtHearings";
import { NVC_DAY_LABELS } from "./nvcDayNotice";
import { VISA_LOOK_REMINDER_LABEL } from "./visaLooks";

export interface DeadlineDigestWords {
  subject: string;
  headline: string;
  preview: string;
}

const NVC_ROWS: ReadonlySet<string> = new Set(Object.values(NVC_DAY_LABELS));
const needs = (n: number) => (n === 1 ? "needs" : "need");

/**
 * The words for a digest's rows: how many are overdue, how many are court hearings, visa statuses to look at and NVC's
 * news (by their rows' names). A most urgent row with a title of its own (perm/deadlines/ownCaseWords.ts) opens the email.
 */
export function digestItemWords(items: readonly { urgency: string; deadlineType: string; title?: string; note?: string }[]): DeadlineDigestWords {
  const lead = items[0];
  if (lead?.title) {
    const more = items.length - 1;
    const line = more > 0 ? `${lead.title}, plus ${more} more date${more === 1 ? "" : "s"}` : lead.title;
    return { subject: line, headline: line, preview: lead.note ?? line };
  }
  const notices = items.map((i) => caseNoticeOfLabel(i.deadlineType));
  const [first] = notices;
  if (first && notices.every((n) => n === first)) {
    const { label, preview } = CASE_NOTICE_WORDS[first];
    return { subject: label, headline: label, preview };
  }
  return deadlineDigestWords(
    items.length,
    items.filter((i) => i.urgency === "overdue").length,
    items.filter((i) => i.deadlineType === HEARING_REMINDER_LABEL).length,
    items.filter((i) => i.deadlineType === VISA_LOOK_REMINDER_LABEL).length,
    items.filter((i) => NVC_ROWS.has(i.deadlineType)).length,
    notices.filter((n) => n !== null).length,
  );
}

export function deadlineDigestWords(total: number, overdue: number, hearings: number = 0, looks: number = 0, nvc: number = 0, notices: number = 0): DeadlineDigestWords {
  if (nvc > 0 && nvc === total) {
    const line = total === 1 ? "The National Visa Center has reached your case's day" : `The National Visa Center has reached the day of ${total} cases`;
    return { subject: line, headline: line, preview: "From the State Department's weekly NVC dates" };
  }
  if (looks > 0 && looks === total) {
    const line = total === 1 ? "Time to look at your visa status again" : `Time to look at ${total} visa statuses again`;
    return { subject: line, headline: line, preview: "A week or more since the last look at State's status page" };
  }
  if (hearings > 0 && hearings === total) {
    const line = total === 1 ? "An immigration court hearing is coming up" : `${total} immigration court hearings are coming up`;
    return {
      subject: line,
      headline: line,
      preview: total === 1 ? "A reminder of your immigration court hearing" : `A reminder of ${total} immigration court hearings`,
    };
  }
  const plural = total === 1 ? "" : "s";
  // What the subject and the preview call them, and what the headline does.
  const other = hearings + looks + nvc + notices > 0;
  const named = other ? `case date${plural}` : `PERM deadline${plural}`;
  const short = other ? `${total} case date${plural}` : `${total} deadline${plural}`;
  if (overdue > 0 && overdue === total) {
    const is = total === 1 ? "is" : "are";
    return {
      subject: `${total} ${named} ${is} overdue`,
      headline: `${short} ${is} overdue`,
      preview: `${total} ${named} ${is} past due`,
    };
  }
  if (overdue > 0) {
    return {
      subject: `${total} ${named} ${needs(total)} attention, ${overdue} overdue`,
      headline: `${short} ${needs(total)} attention, ${overdue} overdue`,
      preview: `${overdue} overdue of ${total} ${named}`,
    };
  }
  return {
    subject: `${total} ${named} ${needs(total)} your attention`,
    headline: `${short} ${needs(total)} your attention`,
    preview: `${total} ${named} coming up`,
  };
}
