import { BESIDE_THE_ROAD, ROAD } from "@/lib/road";
import type { StepGroup } from "@/lib/reportedSummary";
import type { SourceKind } from "@/lib/sourceKind";

/**
 * Every public page about a green card step, and which steps it shows from both sources: the agency's own figure
 * and people's reported cases (src/components/community/StepBothSources.tsx). A page is listed with its steps, or
 * exempt with the reason. `src/app/__tests__/step-pages-show-both-sources.test.ts` fails when a page in the site
 * map's step groups is missing here, or when a listed page doesn't render the section, so a new step page can't
 * ship showing one source.
 */

/**
 * Each step's name, the start of a link's words ("The wage request: our count"): the road's own (src/lib/road.ts), and
 * the I-130, which opens the family's road. The cast can't see a missing one, so road.test.ts asks for every group's.
 */
export const STEP_GROUP_NAMES = {
  i130: "The I-130",
  ...Object.fromEntries([BESIDE_THE_ROAD, ...ROAD].flatMap((s) => (s.reported ? [[s.reported.group, s.reported.name]] : []))),
} as Record<StepGroup, string>;

/**
 * A step figure's link words, saying whose figure it is: an agency's own ("the agency's figures") or our count of
 * its records (kind "measured": PERM, wage requests, LCAs). Until Nov 25 2026 every one said "the agency's".
 */
export function figuresLinkText(group: StepGroup, kind: SourceKind): string {
  return `${STEP_GROUP_NAMES[group]}: ${kind === "official" ? "the agency's figures" : "our count"}`;
}

/** The two-sources section's opening line, naming the kinds of figure it holds. */
export function sourcesLede(kinds: readonly SourceKind[], withReported: boolean): string {
  const official = kinds.includes("official");
  const ours = kinds.includes("measured");
  const whose = official && ours
    ? "The agency's figures and our own daily count of its records"
    : ours
      ? "Our own daily count of the agency's records"
      : "The agency's own count";
  return withReported
    ? `${whose}, beside how long the cases people reported to us took.`
    : `${whose} for each step, dated, beside the reported steps on this page.`;
}

export type StepPage = { groups: readonly StepGroup[]; reported: boolean } | { exempt: string };

/** `reported: false`: the page shows people's reported steps itself, so the section adds only the agency's figures. */
export const STEP_PAGES: Record<string, StepPage> = {
  // Wage request
  "/pwd-cases": { groups: ["pwd"], reported: true },
  "/tools/pwd-calculator": { groups: ["pwd"], reported: true },
  "/tools/wage-levels": { groups: ["pwd"], reported: true },
  "/tools/pwd-validity": { exempt: "a date rule: when a determination expires, not how long a step takes" },
  // Recruitment
  "/perm-recruitment": { groups: ["pwd", "perm"], reported: true },
  "/tools/perm-deadline-calculator": { exempt: "deadline arithmetic from the case's own dates" },
  "/perm-layoff-disclosures": { exempt: "layoffs reported on PERM forms, not a wait" },
  // PERM
  "/perm-cases": { groups: ["perm"], reported: true },
  "/tools/perm-timeline-calculator": { groups: ["perm"], reported: true },
  "/perm-queue": { groups: ["perm"], reported: true },
  // Folded into the PERM board's sections (Dec 2026); each address answers with a 308 to its section, and the board
  // shows both sources. Listed while the site map still names them.
  "/perm-queue#wait": { exempt: "a section of /perm-queue, which shows both sources" },
  "/perm-queue#today": { exempt: "a section of /perm-queue, which shows both sources" },
  "/perm-decision-activity": { groups: ["perm"], reported: true },
  "/perm-queue#filings": { exempt: "a section of /perm-queue, which shows both sources" },
  "/consular-posts#interview": { exempt: "a section of /consular-posts that opens a consulate's page, which shows both sources" },
  "/perm-denial-risk": { exempt: "outcomes by employer and job, not how long a step takes" },
  "/perm-rfi-audit": { groups: ["perm"], reported: true },
  "/tools/which-uscis-form": { exempt: "names the form to file, not how long a step takes" },
  "/tools/rfi-deadline": { exempt: "a deadline from the date on DOL's letter" },
  // I-140
  "/uscis-processing-times": { groups: ["i140", "i485"], reported: true },
  "/tools/uscis-case-inquiry": { groups: ["i140", "i485"], reported: true },
  "/uscis-processing-times/i-140": { exempt: "shows USCIS's figures and the steps people reported for the form itself" },
  "/eb-1-green-card": { exempt: "one category's page: USCIS's posted EB-1 times and people's EB-1 reports, each in its own part" },
  "/h-4-visa": { exempt: "one visa's page: USCIS's posted H-4 times and people's H-4 reports, side by side" },
  "/opt-tracker": { exempt: "one work permit's page: USCIS's posted (c)(3) time and its own quarterly counts; no reported figure is shown" },
  "/niw-processing-time": { exempt: "one category's page: USCIS's posted NIW time and people's NIW reports, side by side in its own figure row" },
  "/tools/i140-trends": { groups: ["i140"], reported: true },
  "/i140-awaiting-visa": { groups: ["i140"], reported: true },
  "/uscis-rfe-rates": { groups: ["i140"], reported: true },
  "/tools/rfe-response-deadline": { exempt: "a deadline from the date on USCIS's notice" },
  "/tools/job-change-check": { exempt: "the rules for changing jobs or a layoff, not a wait" },
  "/tools/job-change-check#exact-days": { exempt: "a section of /tools/job-change-check: a rule about keeping a priority date, not a wait" },
  "/premium-processing": { exempt: "the paid service's own page: its approvals in our sample beside USCIS's limit, and the days left on one case" },
  "/tools/cspa-age-calculator": { exempt: "a child's age under CSPA, from the case's own dates" },
  // Visa availability
  "/visa-bulletin": { groups: ["i485", "consular"], reported: true },
  "/tools/eb2-vs-eb3": { groups: ["i485"], reported: true },
  "/i485-by-field-office": { groups: ["i485"], reported: true },
  "/uscis-service-centers": { exempt: "which center a receipt came from and USCIS's posted times by center; each step's two sources are on the I-140 and I-485 pages" },
  "/uscis-processing-times/i-485": { exempt: "shows USCIS's figures and the steps people reported for the form itself" },
  "/uscis-processing-times/i-765": { exempt: "shows USCIS's figures and the steps people reported for the form itself" },
  "/uscis-processing-times/i-131": { exempt: "shows USCIS's figures and the steps people reported for the form itself" },
  "/uscis-first-in-first-out": { exempt: "counts who was approved out of the cases still waiting, by filing month, not how long a step takes" },
  "/uscis-decisions": { exempt: "lists the cases the sample saw decided each day, not how long a step takes" },
  "/uscis-silent-updates": { exempt: "counts the account updates people reported; USCIS publishes no figure for them" },
  "/uscis-account-reader": { exempt: "reads a USCIS account's update codes" },
  "/tools/ead-extension": { exempt: "a rule about a work permit's automatic extension, not a wait" },
  "/tools/i485-queue-position": { groups: ["i485"], reported: true },
  "/nvc-processing-times": { groups: ["consular"], reported: true },
  "/nvc-waiting-list": { groups: ["consular"], reported: true },
  "/visa-issuances": { groups: ["consular"], reported: true },
  "/consular-posts": { exempt: "shows State's figures and the reported consulate steps itself" },
  "/ceac-visa-status": { groups: ["consular"], reported: true },
  "/221g-administrative-processing": { exempt: "how long a 221(g) lasted as people report it, its own figures beside State's yearly count" },
  "/tools/annual-asylum-fee": { exempt: "A fee and a due day from the reader's own filing date: it has no wait to show from either source" },
  "/tools/unlawful-presence": { exempt: "A count from the reader's own dates under the statute: it has no wait to show from either source" },
  "/visa-refusals": { exempt: "refusals by ground of the law, each year: not how long a step takes" },
  "/visa-wait-times": { exempt: "State's wait for a temporary visa's interview at each consulate, not a green card step" },
  // H-1B
  "/lca-cases": { groups: ["h1b"], reported: true },
  "/h1b-lottery-odds": { groups: ["h1b"], reported: true },
  // Your case
  "/green-card-timelines": { groups: ["pwd", "perm", "i140", "i485", "consular"], reported: false },
  "/tools/green-card-timeline": { groups: ["pwd", "perm", "i140", "i485", "consular"], reported: true },
  "/perm-case-status": { exempt: "one case's own page: DOL's figures are in its result, and people's reported PERM or wage request times sit under it (ReportedStepsNow)" },
};
