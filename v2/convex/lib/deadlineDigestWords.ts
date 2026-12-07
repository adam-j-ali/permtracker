/**
 * The words of the daily deadline email: its subject, the line under the
 * greeting, and the inbox preview. One place, so the subject and the body
 * can't disagree, and so a count of one gets a singular verb (it went out as
 * "1 PERM deadline need your attention" until Oct 11 2026).
 *
 * An immigration court hearing (lib/courtHearings.ts) isn't a PERM deadline:
 * an email of hearings alone says so, and one with both calls them case dates.
 */
import { HEARING_REMINDER_LABEL } from "./courtHearings";

export interface DeadlineDigestWords {
  subject: string;
  headline: string;
  preview: string;
}

const needs = (n: number) => (n === 1 ? "needs" : "need");

/** The words for a digest's rows: how many are overdue, and how many are court hearings (their row's name). */
export function digestItemWords(items: readonly { urgency: string; deadlineType: string }[]): DeadlineDigestWords {
  return deadlineDigestWords(
    items.length,
    items.filter((i) => i.urgency === "overdue").length,
    items.filter((i) => i.deadlineType === HEARING_REMINDER_LABEL).length,
  );
}

export function deadlineDigestWords(total: number, overdue: number, hearings: number = 0): DeadlineDigestWords {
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
  const named = hearings > 0 ? `case date${plural}` : `PERM deadline${plural}`;
  const short = hearings > 0 ? `${total} case date${plural}` : `${total} deadline${plural}`;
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
