/**
 * Every estimate the site shows, and how each one is checked: graded, or named on /estimate-scorecard with the reason
 * it isn't. `ESTIMATORS` names every function in src/lib and convex/lib that dates or predicts something (its test
 * reads the tree), so a new estimate can't ship without saying which it is.
 *
 * Plain module.
 */

import type { CheckRow } from "./checks";

/** Estimates the site shows that the scorecard doesn't grade, and why. */
export const UNGRADED = {
  "i140-queue": {
    name: "The I-140 queue",
    href: "/uscis-processing-times/i-140#queue",
    why: "Built from USCIS's published counts. Grading it needs the decision days of the petitions it was made for, which our checks of USCIS receipts have recorded only since November 29, 2026.",
  },
  "month-ahead": {
    name: "How many who filed when you did are decided in the months ahead",
    href: "/uscis-processing-times/i-485#sample",
    why: "The speed of the last weeks, carried forward for everyone who filed a form in one month. Each page prints how far off the sum is against the months filed before it. From December 31, 2026 we keep what each answer stood on at every month's end, so it can be graded once its months have passed.",
  },
  "n400-line": {
    name: "When an N-400 is decided, by field office",
    href: "/n400-by-field-office#checked",
    why: "Three dates, at three speeds each office has really worked at. The page works out the same sum from past days and prints what it would have said beside what happened.",
  },
  "uscis-posted": {
    name: "When will USCIS decide my case?",
    href: "/tools/uscis-case-inquiry",
    why: "USCIS's own posted time, which it says covers 80% of cases. On December 22, 2026 we set it against cases people reported to us: 84% of 141 EB-2 petitions (I-140) were decided within the time posted when they were filed, and 30% of 61 with a national interest waiver. Decided cases get reported more often, so both shares read high.",
  },
  "green-card-line": {
    name: "Your place in the green card line",
    href: "/tools/i485-queue-position#people-ahead",
    why: "The people ahead of a priority date and the years at last year's speed. Each is graded only when that date becomes current, which can take years.",
  },
  "green-card-plan": {
    name: "Green card timeline and planner",
    href: "/tools/green-card-timeline",
    why: "Each step's span comes from a published or reported figure. Grading the whole plan needs cases followed all the way to the card.",
  },
  "consular-interview": {
    name: "When a consulate interview should be scheduled",
    href: "/consular-posts",
    why: "State's monthly update names the month of complete cases being scheduled at each post. Grading our date needs the day each case was scheduled, which State doesn't publish.",
  },
  "your-steps": {
    name: "The other steps on your own case",
    href: "/uscis-processing-times",
    why: "Family, work permit, TPS, DACA, naturalization and other USCIS steps are dated mostly by USCIS's posted time or by what we counted on the receipts we check. Only the I-140 and I-485 ranges are totaled on this page.",
  },
} as const;

export type UngradedKey = keyof typeof UNGRADED;

/**
 * How a function's figure is checked: a row of "Every estimate, checked" or the daily sample, the level tool's own
 * test, an entry above, or null for a function that estimates nothing the site shows as ours.
 */
export type Check = CheckRow["key"] | "daily-sample" | "own-page" | UngradedKey | null;

export const ESTIMATORS: Record<string, Check> = {
  estimateByPace: "perm-line",
  estimateMovedLine: "perm-line",
  estimateMovedOpen: "perm-line",
  estimatePermCase: "perm-line",
  estimateQueueDecision: "perm-line",
  estimateRfiCase: "perm-rfi",
  estimateNextStart: "perm-month-start",
  estimatePwdDay: "pwd-day",
  estimatePwdDetermination: "pwd-day",
  estimatePwdQueue: "pwd-day",
  estimatePriorityDate: "bulletin",
  estimateDay: "h2a",
  predictOurs: "daily-sample",
  predictWatched: "daily-sample",
  predictSeasonal: "daily-sample",
  predictBulletinRelease: "daily-sample",
  estimateLevel: "own-page",
  estimateI140Queue: "i140-queue",
  estimateMonthsAhead: "month-ahead",
  estimateN400Line: "n400-line",
  estimateLine: "green-card-line",
  estimateScheduling: "consular-interview",
  estimatePending: "your-steps",
  estimateOfStep: "your-steps",
  // Not an estimate of ours: the page's own rows, a progress bar, USCIS's account count, a pasted field, sizes of text.
  estimateChecks: null,
  estimateProgress: null,
  estimateNow: null,
  estimateStep: null,
  estimateIn: null,
  estimateNoteText: null,
  estimateMessageTokens: null,
  estimateStringTokens: null,
  estimateTokensOf: null,
  projectCaseForCard: null,
  estimatePath: null,
  estimateDays: null,
  estimateTotalsValidator: null,
};
