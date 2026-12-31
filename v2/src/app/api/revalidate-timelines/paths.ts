import { BADGE_KINDS } from "@/lib/badge";
import { openForms } from "@convex/lib/formTimeline";

/**
 * Every page that reads the shared timelines' board (`communityTimelines.board`). A sibling module: a route file
 * may export only handlers. An office's own page reads `communityTimelines.office` and is refreshed by its code.
 */
// The embed other sites carry draws the same board, and one guide prints what its contacts led to.
export const TIMELINE_PAGES: readonly string[] = ["/green-card-timelines", "/embed/reported-timelines", "/guides/how-to-reach-a-person-at-uscis"];

/**
 * The other pages that read the merged list of reported cases (`src/lib/db/communityReports.ts`), refreshed with the
 * board's whenever the list changes: the I-140 form page shows the I-140s people reported. The timelines page reads
 * the list too, and is already among the board's pages.
 */
export const LIST_PAGES: readonly string[] = [
  "/uscis-processing-times/i-140",
  // The pages that draw the reported cases' summary (scripts/lib_reported_summary.py), which moves every day.
  "/uscis-processing-times/i-485",
  "/uscis-processing-times/i-765",
  "/uscis-processing-times/i-131",
  // How often account updates come and what came after them.
  "/uscis-silent-updates",
  // How long the card takes in the mail.
  "/today",
  // What shared asylum timelines add up to, worked out once a week.
  "/uscis-processing-times/i-589",
  // Beside the case: the H-4, visitor, student and L-2 I-539s.
  "/uscis-processing-times/i-539",
  // The work permit tool shows what people reported for their H-4 papers.
  "/tools/ead-extension",
  "/uscis-processing-times/i-129",
  // The forms shared on their own: their figures, from those timelines and from saved cases that count.
  ...openForms().map((f) => `/uscis-processing-times/${f.form.toLowerCase()}`),
  "/consular-posts",
  // The NIW page sets the reported NIW approvals beside USCIS's posted time.
  "/eb-1-green-card",
  "/h-4-visa",
  "/niw-processing-time",
];

/**
 * The articles that draw the reported cases' figures (`<ReportedStepsNow />`, `<ReportedMedianNow />`), whose caption says they update hourly:
 * without this they kept a day-old render, an article's own window.
 */
export const ARTICLE_PAGES: readonly string[] = [
  "/blog/what-is-perm-labor-certification",
  "/guides/ead-and-advance-parole-timelines",
  "/guides/i485-interview-to-green-card",
  "/guides/i485-timeline-each-step",
  "/guides/i485-transferred-to-field-office",
  "/guides/ultimate-perm-guide-2026",
  "/guides/waiting-on-your-green-card",
];

/**
 * The pages whose "both sources" block prints the reported cases' figures for its steps (StepBothSources, beside the
 * agency's headline), the embeds that carry those blocks, and the badges, whose one read includes the summary
 * (lib/badgeData). `route.test.ts` derives them from everything each page renders (test-utils/pageReads.ts).
 */
export const STEP_PAGES: readonly string[] = [
  "/",
  // The record ledger counts the reported timelines (getRecordLedger, Dec 2 2026).
  "/about",
  "/badges",
  "/h1b-lottery-odds",
  "/i140-awaiting-visa",
  "/i485-by-field-office",
  "/lca-cases",
  "/ceac-visa-status",
  "/nvc-processing-times",
  "/embed/nvc-times",
  "/nvc-waiting-list",
  "/perm-cases",
  "/perm-decision-activity",
  "/perm-queue",
  "/perm-recruitment",
  "/perm-rfi-audit",
  "/pwd-cases",
  "/tools/eb2-vs-eb3",
  "/tools/green-card-timeline",
  "/how-perm-works",
  "/self-petition",
  "/tools/i140-trends",
  "/tools/i485-queue-position",
  "/tools/perm-timeline-calculator",
  "/tools/pwd-calculator",
  "/tools/uscis-case-inquiry",
  "/uscis-processing-times",
  "/uscis-rfe-rates",
  "/visa-bulletin",
  "/visa-issuances",
  "/embed/consular-posts",
  "/embed/green-card-timeline",
  "/embed/i140-trends",
  "/embed/i485-by-field-office",
  "/embed/i485-position",
  "/embed/perm-processing-times",
  "/embed/perm-queue",
  "/embed/perm-timeline",
  "/embed/priority-date",
  "/embed/pwd-queue",
  "/embed/visa-bulletin",
  ...BADGE_KINDS.map((k) => `/badge/${k}.svg`),
];

/** Every fixed page a valid call refreshes. */
export const FIXED_PAGES: readonly string[] = [...TIMELINE_PAGES, ...LIST_PAGES, ...ARTICLE_PAGES, ...STEP_PAGES];

/** The family each USCIS office's page lives under. */
export const OFFICE_PAGES = "/i485-by-field-office";

/** The most offices one call may name; a decision touches one, an edit that changes the office two. */
// The summary's windows move every day, so one hourly build can move every office's and every consulate's figures.
export const MAX_OFFICES = 120;

export const POST_PAGES = "/consular-posts";

export const MAX_POSTS = 200;
