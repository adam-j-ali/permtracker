/**
 * What a review stage's two lists (the cases waiting there, and the cases that left it) sort, filter and search by,
 * how their days print, and their Download CSVs. A plain module: the browsers (src/components/rfi/) draw with it and
 * /api/stage-cases pages with it, so a sort is one rule on both sides.
 */
import { shortDate } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";
import { SITE_URL } from "@/lib/constants/site";
import type { StageCase } from "@/lib/db/rfi";
import { moveLabel } from "@/lib/stageMoves";
import type { StageExit } from "@/lib/stageWait";
import { daysBetween } from "@/lib/time";

import type { CsvSpec } from "./csv";
import type { ListSpec } from "./serverList";

/** Days the case has waited at this stage so far, or null with no start on record. */
export function daysHere(r: Pick<StageCase, "startOn">, today: string = easternDay()): number | null {
  if (!r.startOn) return null;
  return Math.max(0, daysBetween(r.startOn, today));
}

/** A day as a table prints it: "Oct 5" this year, "Sep 22, 2025" before it. */
export function tableDay(iso: string, today: string = easternDay()): string {
  const full = shortDate(iso) ?? iso;
  return iso.slice(0, 4) === today.slice(0, 4) ? full.replace(/, \d{4}$/, "") : full;
}

/** Where the wait starts, as the table prints it. */
export function hereSince(r: Pick<StageCase, "startOn" | "startSource">, today: string = easternDay()): string {
  if (!r.startOn) return "Not on record";
  return r.startSource === "denied" ? `Denied ${tableDay(r.startOn, today)}` : tableDay(r.startOn, today);
}

const caseSearch = (r: { caseNumber: string; employer: string | null; jobTitle: string | null }) =>
  `${r.caseNumber} ${r.employer ?? ""} ${r.jobTitle ?? ""}`;
const caseName = (r: { caseNumber: string; employer: string | null }) => r.employer ?? r.caseNumber;

/** The cases waiting at a stage: every column sorts, the filter is the filing year. */
export const STAGE_CASES_SPEC: ListSpec<StageCase> = {
  sorts: {
    case: (r) => r.caseNumber,
    employer: (r) => r.employer,
    title: (r) => r.jobTitle,
    filed: (r) => r.filingDate,
    since: (r) => r.startOn ?? null,
    days: (r) => daysHere(r),
  },
  facets: { year: (r) => (r.filingDate ? r.filingDate.slice(0, 4) : null) },
  searchText: caseSearch,
  suggestText: caseName,
};

/** The cases that left a stage: every column sorts, the filter is where each went. */
export const STAGE_EXITS_SPEC: ListSpec<StageExit> = {
  sorts: {
    case: (r) => r.caseNumber,
    employer: (r) => r.employer,
    to: (r) => moveLabel(r.to),
    left: (r) => r.leftOn,
    since: (r) => r.startOn,
    days: (r) => r.days,
  },
  facets: { to: (r) => moveLabel(r.to) },
  searchText: caseSearch,
  suggestText: caseName,
};

const fromWords = (s: string | null | undefined) =>
  s === "seen" ? "our daily check" : s === "denied" ? "DOL denial date" : "";
const caseUrl = (n: string) => `${SITE_URL}/perm-case-status?case=${encodeURIComponent(n)}`;

/** The waiting list's Download CSV, as the stage browser's button writes it. */
export function stageCasesCsv(slug: string, status: string, asOf: string | null): CsvSpec<StageCase> {
  return {
    filename: `perm-${slug}${asOf ? `-${asOf}` : ""}.csv`,
    header: ["case_number", "filing_date", "employer", "job_title", "status", "waiting_since", "waiting_since_from", "days_at_stage", "permtracker_url"],
    row: (r) => [
      r.caseNumber,
      r.filingDate,
      r.employer,
      r.jobTitle,
      status,
      r.startOn ?? null,
      fromWords(r.startSource),
      daysHere(r, asOf ?? undefined),
      caseUrl(r.caseNumber),
    ],
  };
}

/** The answered list's Download CSV, as the stage browser's button writes it. */
export function stageExitsCsv(slug: string, asOf: string | null): CsvSpec<StageExit> {
  return {
    filename: `perm-${slug}-answered${asOf ? `-${asOf}` : ""}.csv`,
    header: ["case_number", "left_on", "moved_to", "waiting_since", "waiting_since_from", "days_at_stage", "filing_date", "employer", "job_title", "status_now", "permtracker_url"],
    row: (r) => [
      r.caseNumber,
      r.leftOn,
      r.to,
      r.startOn,
      fromWords(r.startSource),
      r.days,
      r.filingDate,
      r.employer,
      r.jobTitle,
      r.nowStatus,
      caseUrl(r.caseNumber),
    ],
  };
}
