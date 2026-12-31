import "server-only";
import { cache } from "react";

import { ASYLUM_TIMELINES_OPEN } from "@convex/lib/asylumTimeline";
import { ASYLUM_FIGURES_KEY, parseAsylumFigures, type AsylumFigures } from "../asylumFigures";
import { parseReportView, reportView, type BusiestPost, type PostReportMonths, type ReportView } from "../consularReportView";
import { parsePriorityDateView, type PriorityDateView } from "../priorityDateCohorts";
import {
  WORK_DETAILS_KEY,
  parseSincePause,
  parseSummary,
  parseWorkDetailOutcomes,
  reportedSummaryKey,
  type PlaceSummary,
  type ReportedGroup,
  type ReportedSummary,
  type SincePause,
  type StepFigure,
  type WorkDetailOutcomes,
} from "../reportedSummary";
import { parseStepPlaces, type StepPlaces } from "../stepPlaces";
import { STEP_GROUP_NAMES } from "../stepSources";
import { basisFor, heldFrames, parseStepDays, STEP_BASES, stepTimes, type CountedBy, type HeldFrames, type StepDays, type StepBasis, type StepChoice, type StepTimes } from "../stepTimes";
import { timeFrameDays, type TimeFrame } from "../timeFrame";
import { softFail } from "../softRead";
import { parseUpdateFigures, updatesKey, type UpdateFigures, type UpdatesGroup } from "../updateFigures";
import { rows } from "./client";

/**
 * One stored summary of the reported cases (scripts/build_reported_cases.py writes `reported_summary` each hour):
 * "all", "office:<code>", "post:<slug>" or a consulate's reports ("reports:..."). Null when the build hasn't made that
 * one (an office with too few cases); a failed read throws, so the page keeps its last good render.
 */
const read = cache(async (key: string): Promise<string | null> => {
  try {
    const got = await rows<{ body: string }>("SELECT body FROM reported_summary WHERE key = ?", [key]);
    return got[0]?.body ?? null;
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
});

export const getReportedSummary = async (): Promise<ReportedSummary | null> =>
  parseSummary<ReportedSummary>(await read(reportedSummaryKey("employment")));

export const getOfficeSummary = async (code: string): Promise<PlaceSummary | null> =>
  parseSummary<PlaceSummary>(await read(reportedSummaryKey("employment", code)));

/** Every family-based case, kept apart from the employment-based figures in "all" (the build's "family", Nov 29 2026). */
export const getFamilySummary = async (): Promise<ReportedSummary | null> =>
  parseSummary<ReportedSummary>(await read(reportedSummaryKey("family")));

/** One office's family-based cases, kept apart from its employment-based ones (the build's "office-family:<code>"). */
export const getOfficeFamilySummary = async (code: string): Promise<PlaceSummary | null> =>
  parseSummary<PlaceSummary>(await read(reportedSummaryKey("family", code)));

/** The groups a person's own step is set beside (the build's "peers:<basis>", scripts/lib_step_peers.py), as stored. */
export const getPeerGroups = (basis: ReportedGroup): Promise<string | null> => read(`peers:${basis}`);

export const getPostSummary = async (slug: string): Promise<PlaceSummary | null> =>
  parseSummary<PlaceSummary>(await read(`post:${slug}`));

/**
 * The NIW's and EB-1's decided share approved by field of work, research or industry, and who filed (the build's
 * "niw-eb1-details"): totals only, each group past its floor. Null before the build makes them.
 */
export const getWorkDetailOutcomes = async (): Promise<WorkDetailOutcomes | null> => parseWorkDetailOutcomes(await read(WORK_DETAILS_KEY));

/**
 * What shared asylum timelines add up to (the build's "asylum"), or null while there's nothing that may show. Nothing is
 * read while asylum timelines are closed.
 */
export const getAsylumFigures = async (): Promise<AsylumFigures | null> =>
  ASYLUM_TIMELINES_OPEN ? parseAsylumFigures(await read(ASYLUM_FIGURES_KEY)) : null;

/** People with your priority date (the build's "priority-dates"): every line, or null before the build makes it. */
export const getPriorityDateView = async (): Promise<PriorityDateView | null> => parsePriorityDateView(await read("priority-dates"));

/**
 * One consulate's "What people report" (the build's "reports:<slug>"), or the figures for a consulate nobody has
 * reported yet ("reports:_none"). Null when the build hasn't made them yet: the page says they can't be read.
 */
export async function getPostReports(slug: string): Promise<ReportView | null> {
  const stored = parseReportView((await read(`reports:${slug}`)) ?? (await read("reports:_none")));
  return stored ? reportView(stored) : null;
}

/**
 * The consulates where people report a regular immigrant visa interview since the pause (the build's "since-pause",
 * scripts/lib_reported_summary.py since_pause); null before the build makes it.
 */
export const getSincePause = async (): Promise<SincePause | null> => parseSincePause(await read("since-pause"));

/** Every consulate's reports together, and the busiest consulates (the build's "reports:all"); null before it's made. */
export async function getEveryPostReports(): Promise<{ all: ReportView; busiest: BusiestPost[]; postMonths: PostReportMonths } | null> {
  const stored = parseReportView(await read("reports:all"));
  return stored ? { all: reportView(stored), busiest: stored.busiest ?? [], postMonths: stored.postMonths ?? {} } : null;
}

/** One form and code's row in the account updates' figures (scripts/lib_reported_summary.py account_code_view). */
export interface AccountCodeTimes {
  form: string;
  code: string;
  people: number;
  /** How many in the last 30 days, once that's `floor` or more; null below. */
  last30: number | null;
  /** How many of them dated both the filing and the update. */
  dated: number;
  /** Days from the form's filing to the update, once `floor` people date both; null below. */
  median: number | null;
  p25: number | null;
  p75: number | null;
}

export { updatesKey, type UpdatesGroup };

/** One group of account updates' figures; null when the build made none (under 5 people, or not built yet). */
export const readUpdates = async (group: UpdatesGroup): Promise<UpdateFigures | null> => parseUpdateFigures(await read(updatesKey(group)));

/** Silent updates people noted in the community sheets, by day (scripts/lib_reported_summary.py silent_update_view). */
export interface SilentUpdateDays {
  asOf: string;
  /** Everyone counted across the days. */
  people: number;
  days: { day: string; people: number }[];
}

/** The silent updates by day; null before the build makes them or under its floor. */
export async function getSilentUpdateDays(): Promise<SilentUpdateDays | null> {
  const body = await read("silent-updates");
  if (!body) return null;
  const d = JSON.parse(body) as { asOf?: unknown; people?: unknown; days?: unknown };
  if (typeof d.asOf !== "string" || typeof d.people !== "number" || !Array.isArray(d.days)) return null;
  const days = d.days.flatMap((r: Record<string, unknown>) =>
    typeof r.day === "string" && typeof r.people === "number" ? [{ day: r.day, people: r.people }] : [],
  );
  return { asOf: d.asOf, people: d.people, days };
}

/** The account updates people listed on the timelines they shared; null before the build makes them. */
export async function getAccountCodeTimes(): Promise<{ asOf: string; floor: number; codes: AccountCodeTimes[] } | null> {
  const body = await read("account-codes");
  if (!body) return null;
  const d = JSON.parse(body) as { asOf?: unknown; floor?: unknown; codes?: unknown };
  if (typeof d.asOf !== "string" || typeof d.floor !== "number" || !Array.isArray(d.codes)) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const codes = d.codes.flatMap((r: Record<string, unknown>) =>
    typeof r.form === "string" && typeof r.code === "string" && typeof r.people === "number"
      ? [{ form: r.form, code: r.code, people: r.people, last30: num(r.last30), dated: num(r.dated) ?? 0, median: num(r.median), p25: num(r.p25), p75: num(r.p75) }]
      : [],
  );
  return { asOf: d.asOf, floor: d.floor, codes };
}

/** The steps a reader can pick, in the journey's order; null before the build makes the list. */
export async function getStepChoices(): Promise<{ today: string; steps: StepChoice[] } | null> {
  const body = await read("days:index");
  if (!body) return null;
  const d = JSON.parse(body) as { today?: unknown; steps?: unknown };
  if (typeof d.today !== "string" || !Array.isArray(d.steps)) return null;
  const names: Readonly<Record<string, string>> = STEP_GROUP_NAMES;
  // The build names the categories a step has a list for apart from its two bases; the picker offers them in one box.
  const steps = (d.steps as (Omit<StepChoice, "bases"> & { bases: readonly string[]; categories?: readonly string[] })[]).map(({ categories, ...s }) => ({
    ...s,
    bases: STEP_BASES.filter((b) => s.bases.includes(b) || categories?.includes(b)),
    group: names[s.group] ?? "Other steps",
  }));
  return { today: d.today, steps };
}

/** Every step place by place (the build's "stepplaces"); null before the build makes it. */
export const getStepPlaces = async (): Promise<StepPlaces | null> => parseStepPlaces(await read("stepplaces"));

/** A field office, service center or consulate ("office:SFV", "center:NSC", "post:mumbai"). */
export const PLACE = /^(?:(?:office|center):[A-Z]{3}|post:[a-z0-9-]{2,40})$/;

/** One place's stored cases, step by step ("placedays:..."): the publicly listed cases alone. */
async function placeDays(place: string): Promise<Record<string, StepDays> | null> {
  const body = await read(`placedays:${place}`);
  if (!body) return null;
  const d = JSON.parse(body) as { today: string; from: string; steps: Record<string, [number, number][]> };
  return Object.fromEntries(Object.entries(d.steps).map(([id, rows]) => [id, { today: d.today, from: d.from, rows }]));
}

/** Each step's figure at one place over a picked time frame; null where no cases are stored. */
export async function getPlaceTimes(place: string, frame: TimeFrame): Promise<Record<string, StepTimes> | null> {
  const stored = await placeDays(place);
  return stored && Object.fromEntries(Object.entries(stored).map(([id, days]) => [id, stepTimes(days, timeFrameDays(frame, days.today, days.from))]));
}

/** The picks of a time frame box that have a figure at one place, over the named steps. */
export async function getPlaceHeld(place: string, steps: readonly string[]): Promise<HeldFrames> {
  const stored = await placeDays(place);
  return heldFrames(steps.flatMap((id) => (stored && Object.hasOwn(stored, id) ? stored[id]! : [])));
}

/** The same over every case of one kind: the picks a box over these steps can offer. */
export async function getStepHeld(steps: readonly string[], basis: StepBasis, by: CountedBy): Promise<HeldFrames> {
  const lists = await Promise.all(steps.map(async (step) => parseStepDays(await read(`days:${basis}:${step}`))));
  return heldFrames(lists.flatMap((l) => l ?? []), by);
}

/** A centers page's stored I-140 rows ("centers") with each box's picks, or null before the build makes them. */
export interface CenterSummaries {
  today: string;
  centers: Record<string, { cases: number; steps: StepFigure[]; held?: HeldFrames }>;
}

export async function getCenterSummaries(): Promise<CenterSummaries | null> {
  const body = await read("centers");
  if (!body) return null;
  const d = JSON.parse(body) as CenterSummaries;
  await Promise.all(Object.entries(d.centers).map(async ([code, c]) => (c.held = await placeHeld(`center:${code}`, c.steps.map((s) => s.id)))));
  return d;
}

/** One step's figure over a picked time frame, counted from its stored cases; null for a step with none. */
export async function getStepTimes(step: string, basis: StepBasis, frame: TimeFrame, by: CountedBy): Promise<StepTimes | null> {
  const stored = parseStepDays(await read(`days:${basis}:${step}`));
  return stored ? stepTimes(stored, timeFrameDays(frame, stored.today, stored.from), by) : null;
}

/** What a page hands a time frame box over reported steps; a failed read leaves the box offering every pick. */
export const stepHeld = (steps: readonly string[], basis: StepBasis = "employment"): Promise<HeldFrames | undefined> =>
  getStepHeld(steps, basis, "finished").catch(softFail("reportedSummary.stepHeld", undefined));

export const placeHeld = (place: string, steps: readonly string[]): Promise<HeldFrames | undefined> =>
  getPlaceHeld(place, steps).catch(softFail("reportedSummary.placeHeld", undefined));

/** The same for HowSoon's opening step, over the kind of case it opens on. */
export const howSoonHeld = (step: string, choices: readonly StepChoice[] | undefined, basis: StepBasis = "employment") =>
  stepHeld([step], basisFor(choices?.find((c) => c.id === step), basis));
