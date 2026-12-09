/**
 * "How long does an NIW take?" The national interest waiver is an EB-2 category of Form I-140 that the person files
 * for themselves, and USCIS posts one time for it ("Advanced degree or exceptional ability requesting a National
 * Interest Waiver (NIW)"): the time within which it finished 80% of the NIW petitions it decided over the past six
 * months. Premium processing's time is USCIS's own rule, from its premium processing page. People's reported NIW
 * decisions (scripts/lib_reported_summary.py, the steps "i140-regular-niw" and "i140-premium-niw") stand beside
 * USCIS's figure, labelled as theirs, never in place of it.
 *
 * Plain module: the row, its words and the reported figures. The opening line and USCIS's questions are worded by
 * src/lib/postedTimePage.ts, the same words as every posted-time page.
 */

import { formatInt } from "@/lib/format";
import type { OfficeTimes } from "@/lib/postedOffices";
import { postedFaqs, postedLead, type PostedFaq, type PostedSubject, type PremiumRule } from "@/lib/postedTimePage";
import { stepTrend, windowText, type StepFigure } from "@/lib/reportedSummary";

/** The NIW's row in `uscis_posted_times`. */
export const NIW_POSTED = { form: "I-140", subtype: "136A-NIW" } as const;

/**
 * USCIS's premium processing page lists Form I-140 petitions in the E21 national interest waiver classification
 * under "adjudicative action to be taken within 45 business days" (read Dec 9 2026; USCIS's own date on the page, Nov
 * 10 2026), with the E13 multinational executives and managers. The clock starts when USCIS receives Form I-907, and
 * a request for evidence or a notice of intent to deny stops it; a new one starts when USCIS receives the answer.
 */
export const NIW_PREMIUM = {
  businessDays: 45,
  quote: "adjudicative action to be taken within 45 business days",
  lists: "Form I-140 petitions for an EB-2 national interest waiver (E21 NIW)",
  forOne: "an NIW petition",
  source: {
    name: "How Do I Request Premium Processing?",
    href: "https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing",
    updated: "2026-11-10",
    read: "2026-12-09",
  },
} as const satisfies PremiumRule;

/** The NIW page's row and its words. */
export const NIW: PostedSubject = {
  posted: NIW_POSTED,
  premium: NIW_PREMIUM,
  plural: "NIW petitions",
  one: "an NIW petition",
  printsOne: "I-140 petitions asking for a national interest waiver",
  leadOne: "an NIW petition",
  leadPlural: "NIW petitions",
  ask: {
    howLong: "How long does an NIW take at USCIS?",
    premium: "How long does NIW premium processing take?",
    trend: "Is the NIW processing time going up or down?",
    inquiry: "When can I ask USCIS about my NIW petition?",
    offices: "Does each service center post its own NIW time?",
  },
};

/** The steps people report for an NIW, without premium processing and with it, in that order. */
export const NIW_REPORTED_STEPS = ["i140-regular-niw", "i140-premium-niw"] as const;

const PREMIUM_STEP = "i140-premium-niw";

/** The NIW steps people reported, in NIW_REPORTED_STEPS' order, each with a figure; a step too thin for one is left out. */
export function niwReports(steps: readonly StepFigure[]): StepFigure[] {
  return NIW_REPORTED_STEPS.flatMap((id) => steps.find((s) => s.id === id && s.median !== null) ?? []);
}

export interface ReportFigure {
  id: string;
  label: string;
  value: string;
  note: string;
  trend: ReturnType<typeof stepTrend>;
}

const days = (n: number) => `${formatInt(n)} ${n === 1 ? "day" : "days"}`;

/** Each reported step as a figure beside USCIS's: named as people's reports, its median, count, window and move. */
export function reportFigures(steps: readonly StepFigure[]): ReportFigure[] {
  return steps.flatMap((s) =>
    s.median === null
      ? []
      : [
          {
            id: s.id,
            label: s.id === PREMIUM_STEP ? "People's reports, with premium" : "People's reports, without premium",
            value: days(s.median),
            note: `median of ${formatInt(s.n)} approved in ${windowText(s.windowDays)}${s.before ? ", against the 6 months before" : ""}`,
            trend: stepTrend(s),
          },
        ],
  );
}

/** What people reported, worded from their figures: null when no NIW step has one. */
function reportedAnswer(steps: readonly StepFigure[]): PostedFaq | null {
  const regular = steps.find((s) => s.id !== PREMIUM_STEP && s.median !== null);
  const premium = steps.find((s) => s.id === PREMIUM_STEP && s.median !== null);
  if (!regular && !premium) return null;
  const counted = (s: StepFigure) => `${formatInt(s.n)} approved in ${windowText(s.windowDays)}`;
  const premiumClause = (s: StepFigure) =>
    `(${counted(s)}, counted from the day premium processing was asked for, when that came after filing)`;
  const parts = [
    regular ? `${days(regular.median!)} from filing to approval without premium processing (${counted(regular)})` : null,
    premium
      ? regular
        ? `${days(premium.median!)} with it ${premiumClause(premium)}`
        : `${days(premium.median!)} from filing to approval with premium processing ${premiumClause(premium)}`
      : null,
  ].filter((p): p is string => p !== null);
  return {
    q: "How long do people say their NIW took?",
    a: `The NIW petitions people reported took a median of ${parts.join(", and ")}. Self-reported, beside USCIS's own figure, never in place of it.`,
  };
}

/** The opening line under the heading: the posted time with its date, then premium processing. 25 words at most. */
export const niwLead = (times: OfficeTimes | null): string => postedLead(times, NIW);

/**
 * The questions the figures answer: USCIS's how long first, then what people reported (labelled as theirs), then
 * premium processing and the rest of USCIS's. Each is asked only when its figures are there.
 */
export function niwFaqs(times: OfficeTimes | null, reported: readonly StepFigure[]): PostedFaq[] {
  const posted = postedFaqs(times, NIW);
  const people = reportedAnswer(reported);
  if (!people) return posted;
  const at = posted[0]?.q === NIW.ask.howLong ? 1 : 0;
  return [...posted.slice(0, at), people, ...posted.slice(at)];
}
