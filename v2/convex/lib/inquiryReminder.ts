/**
 * The inquiry reminder's rule (convex/inquiryReminders.ts sends it): one email on the first day a pending USCIS step
 * of a case has waited past the time USCIS takes to finish 93% of similar cases, when USCIS takes a question about it.
 * The day is the one the case page prints (src/lib/caseInquiry.ts): USCIS's posted cutoff passing the receipt date, or
 * the day the page gives as "from about" when the newest posting is older than that. A form USCIS posts no time for
 * takes its six-month default.
 *
 * A step is told once. The case keeps, for each step, the receipt date it was judged on and whether it's still waiting
 * or told: only a step seen waiting first is news when it's reached, so a case saved already past its day (or saved
 * before the reminders began) gets none, and its page says it can be asked about. A step whose office isn't known is
 * reached only when every office's day has come.
 *
 * Pure, so the sender and the tests share it.
 */
import { cutoffsFrom, inquiryAsks, stepInquiry, type InquiryStep, type StepInquiry } from "../../src/lib/caseInquiry";
import type { InquiryAnswer } from "../../src/lib/uscisInquiry";
import type { UscisPosted } from "../../src/lib/uscisPosted";

/** Per step, "2026-01-15 waiting" or "2026-01-15 told": the receipt date first, so a corrected date starts over. */
export type InquiryMarks = Record<string, string>;

export interface InquiryReached {
  step: InquiryStep;
  form: string;
  /** USCIS's posting day; null for a form it posts no time for. */
  published: string | null;
}

/** Whether one office's answer is that the day has come. The cutoff day itself is too close to call. */
function reached(a: InquiryAnswer, today: string): boolean {
  return a.kind === "now" || (a.kind === "default" && a.now) || (a.kind === "later" && a.from <= today);
}

/** Whether the step can be asked about on `today` wherever it sits. */
function askable(s: StepInquiry, today: string): boolean {
  if (s.kind === "answer") return reached(s.answer, today);
  return s.kind === "byOffice" && s.parts.every((p) => reached(p.answer, today));
}

/**
 * What today says about a case's steps: the marks it should hold, and the steps to tell the person about. A step the
 * posting has no answer for keeps the mark it had.
 */
export function inquiryNews(
  c: Record<string, unknown>,
  marks: InquiryMarks | undefined,
  posted: UscisPosted,
  today: string,
): { marks: InquiryMarks; reached: InquiryReached[] } {
  const next: InquiryMarks = { ...marks };
  const news: InquiryReached[] = [];
  for (const ask of inquiryAsks(c, today)) {
    const s = stepInquiry(ask, cutoffsFrom(posted, ask) ?? undefined, today);
    if (!s || s.kind === "unreadable") continue;
    const told = `${ask.receipt} told`;
    const waiting = `${ask.receipt} waiting`;
    const had = marks?.[ask.step];
    if (had === told) continue;
    if (!askable(s, today)) {
      next[ask.step] = waiting;
      continue;
    }
    if (had === waiting) {
      news.push({ step: ask.step, form: ask.form, published: s.kind === "answer" && s.answer.kind === "default" ? null : s.published });
    }
    next[ask.step] = told;
  }
  return { marks: next, reached: news };
}

/** Whether two sets of marks say the same, so an unchanged case is never written. */
export function sameMarks(a: InquiryMarks | undefined, b: InquiryMarks): boolean {
  const keys = Object.keys(b);
  return keys.length === Object.keys(a ?? {}).length && keys.every((k) => a?.[k] === b[k]);
}

/** The Settings switch each step's reminder follows, beside deadline reminders as a whole. */
export function inquiryReminderSwitch(step: InquiryStep): "emailDeadlineReminderI140" | "emailDeadlineReminderEadAp" | null {
  return step === "i140" ? "emailDeadlineReminderI140" : step === "ead" || step === "ap" ? "emailDeadlineReminderEadAp" : null;
}

/** One step in the email. */
export interface InquiryItem {
  /** "your I-485", "the I-140 for A. Person at Acme Corp". */
  what: string;
  published: string | null;
  /** The case's page, "/cases/<id>". */
  href: string;
}

export interface InquiryReminderContent {
  name: string;
  items: InquiryItem[];
}

const NOUN: Partial<Record<InquiryStep, string>> = { ead: "work permit (I-765)", ap: "travel document (I-131)" };

/** The step in a sentence: the person's own, or the case a manager keeps (caseInSentence's words). */
export function inquiryWhat(side: "waiting" | "managing", caseName: string, r: Pick<InquiryReached, "step" | "form">): string {
  const noun = NOUN[r.step] ?? r.form;
  if (side === "waiting") return `your ${noun}`;
  return caseName ? `the ${noun} for ${caseName}` : `the ${noun} on your case`;
}

export function inquiryReminderSubject(c: Pick<InquiryReminderContent, "items">): string {
  return c.items.length === 1
    ? `You can ask USCIS about ${c.items[0]!.what} now`
    : `You can ask USCIS about ${c.items.length} waiting cases now`;
}
