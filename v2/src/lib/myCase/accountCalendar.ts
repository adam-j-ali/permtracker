/**
 * Every live case an account keeps, on one calendar: the person's own roads, their H-1B and H-2 cases and each family
 * member's. A day is never worked out here. It's read from the engine that owns it: the case's timeline (myTimeline,
 * ownVisaTimeline, seasonalTimeline), its deadlines (roadDeadlines), and the calendar page's own events, which hold the
 * days no timeline step does (OPT's unemployment limit and school reports, day 150 on the asylum clock).
 */
import { format, parseISO } from "date-fns";
import { caseTypeOf } from "@convex/lib/perm/workVisa";
import { caseBasisOf, type CaseBasis } from "@convex/lib/perm/greenCard";
import { myCaseRoad } from "@/lib/myCase/road";
import { roadCaseOf } from "@/lib/myCase/roadCase";
import { caseToCalendarEvents } from "@/lib/calendar/event-mapper";
import { toCalendarCaseData, type CalendarQueryRow } from "@/lib/calendar/fromQuery";
import { DEADLINE_TYPE_LABELS, type DeadlineType } from "@/lib/calendar/types";
import { roadDeadlines } from "@/lib/greenCard/doNow";
import { localDay } from "@/lib/readerToday";

import { myTimeline, ownVisaTimeline, seasonalTimeline, type MyTimeline, type TimelineEvent } from "./timeline";
import { caseNameOf, heldCases, manyCases, type CaseName, type WhoseRow } from "./whose";
import { lowerFirst } from "@convex/lib/format";

export type AccountCase = Record<string, unknown> & { _creationTime: number };

export interface CalendarCase {
  row: AccountCase;
  /** Which case, when the account keeps more than one; null when there's nothing to tell apart. */
  of: CaseName | null;
  /** An H-1B or H-2 case, whose timeline is its own; no estimate is made for it. */
  visa: boolean;
}

export interface CalendarDay {
  key: string;
  caseId: string;
  date: string;
  words: string;
  /** Something to do by the day, never just a date. */
  due: boolean;
  /** May be offered for the person's own Google Calendar: an asylum, TPS or DACA day never is. */
  exportable: boolean;
  of: CaseName | null;
}

/** A case's dates that fall on one day, as one entry. */
export interface CalendarDayGroup extends CalendarDay {
  /** Each date in its own words, in the order they came. `words` is all of them in a line. */
  all: readonly string[];
}

/** "I-485: filed" and "I-485: work permit filed" on one day read "I-485: filed, work permit filed". */
function inOneLine(all: readonly string[]): string {
  let step = "";
  return all
    .map((w) => {
      const own = w.includes(": ") ? w.slice(0, w.indexOf(": ") + 2) : "";
      const rest = own && own === step ? w.slice(own.length) : w;
      step = own;
      return rest;
    })
    .join(", ");
}

/** The days in the order they came, a case's dates on one day together. What's due by a day stays apart from a date. */
export function byDay(days: readonly CalendarDay[]): CalendarDayGroup[] {
  const groups = new Map<string, CalendarDay[]>();
  for (const d of days) {
    const key = `${d.caseId}|${d.date}|${d.due}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  return [...groups].map(([key, list]) => {
    const all = list.map((d) => d.words);
    return { ...list[0]!, key, all, words: inOneLine(all), exportable: list.every((d) => d.exportable) };
  });
}

/**
 * The calendar page's events that are the person's own days, never their employer's filing windows. True where the
 * case's timeline can hold the same day, so one that matches it is said once.
 */
const PERSON_DAYS: Partial<Record<DeadlineType, boolean>> = {
  optEnds: true,
  optUnemploymentLimit: false,
  stemValidationDue: false,
  stemEvaluationDue: false,
  i751WindowOpens: true,
  conditionalCardEnds: true,
  n400FilingOpens: true,
  dacaRenewalOpens: true,
  dacaEnds: true,
  tpsReregistrationOpens: true,
  tpsReregistrationCloses: true,
  tpsEnds: true,
  asylumWorkPermitOpens: false,
  h1bStayEnds: true,
  h1bSixYearsEnd: false,
  h1bExtensionWorkEnds: false,
  h2ThreeYearsEnd: false,
  workVisaGraceEnds: false,
};
const NEVER_EXPORTED: ReadonlySet<DeadlineType> = new Set<DeadlineType>([
  "dacaRenewalOpens", "dacaEnds", "tpsReregistrationOpens", "tpsReregistrationCloses", "tpsEnds", "asylumWorkPermitOpens",
]);
const PRIVATE_ROADS: ReadonlySet<unknown> = new Set(["asylum", "tps", "daca"]);

/** A last day to act: missed, it isn't something that happened. */
const LAST_DAY = /^Marry by$|\bdue$/i;
/** A day that's still to come on the day itself: a last day, an appointment, an end. A filing dated today has happened. */
const COMES_ON_THE_DAY = /^Marry by$|\bdue$|interview|biometrics|\bends$|\bexpires$/i;

/**
 * An event in a few words: "PERM: certified". A label that already names its form ("I-129 filed", "LCA certified")
 * stands alone, and a form's or an agency's capitals ("DS-260 sent", "NVC case created") are never lowered.
 */
function eventWords(e: Pick<TimelineEvent, "label" | "step">): string {
  const form = e.step.split(" ")[0] ?? "";
  if (form && e.label.startsWith(form)) return e.label;
  const label = lowerFirst(e.label);
  return `${e.step}: ${label}`;
}

/** A work visa case's own timeline; null for a green card road, which is drawn from its saved steps. */
export function visaTimelineOf(c: Record<string, unknown>, today: string): MyTimeline | null {
  const type = caseTypeOf(c as Parameters<typeof caseTypeOf>[0]);
  if (type === "green-card") return c.ownVisa === true ? ownVisaTimeline(c, today) : null;
  return type === "h1b" ? ownVisaTimeline(c, today) : seasonalTimeline(c, today);
}

/** The account's cases that count, its own road first, then in the order they were added. */
export function liveCases<T extends AccountCase>(rows: readonly T[]): T[] {
  const live = heldCases(rows as readonly (T & WhoseRow)[]).filter((c) => c.caseStatus !== "closed") as T[];
  const road = roadCaseOf(live);
  return [...live].sort((a, b) => Number(b === road) - Number(a === road) || a._creationTime - b._creationTime);
}

export function accountCalendar(
  rows: readonly AccountCase[],
  calendarRows: readonly CalendarQueryRow[],
  today: string,
): { cases: CalendarCase[]; ahead: CalendarDay[]; past: CalendarDay[] } {
  const live = liveCases(rows);
  const many = manyCases(live as WhoseRow[]);
  const onCalendar = new Map(calendarRows.map((r) => [String(r.id), r]));
  const cases: CalendarCase[] = [];
  const ahead: CalendarDay[] = [];
  const past: CalendarDay[] = [];
  for (const row of live) {
    const id = String(row._id);
    const of = many ? caseNameOf(row as WhoseRow, live as WhoseRow[]) : null;
    const visa = visaTimelineOf(row, today);
    cases.push({ row, of, visa: visa !== null });
    const day = (date: string, words: string, part: { due?: boolean; exportable?: boolean } = {}): CalendarDay => ({
      key: `${id}|${date}|${words}`, caseId: id, date, words, due: part.due ?? false, exportable: part.exportable ?? !PRIVATE_ROADS.has(row.caseBasis), of,
    });
    const events = (visa ?? myTimeline(row, today)).events;
    for (const e of events) {
      const d = day(e.date, !visa && e.phrase ? e.phrase : eventWords(e));
      if (e.ahead || (e.date === today && COMES_ON_THE_DAY.test(e.label))) ahead.push(d);
      else if (!LAST_DAY.test(e.label)) past.push(d);
    }
    // An H-1B's request for evidence is on its own timeline already.
    if (caseTypeOf(row as Parameters<typeof caseTypeOf>[0]) !== "h1b" && row.ownVisa !== true) {
      ahead.push(...roadDeadlines(row as Parameters<typeof roadDeadlines>[0], today).map((d) => day(d.due, d.what, { due: true })));
    }
    const shown = onCalendar.get(id);
    const held = new Set(events.map((e) => e.date));
    for (const e of shown ? caseToCalendarEvents(toCalendarCaseData(shown)) : []) {
      const onTimeline = PERSON_DAYS[e.deadlineType];
      const date = localDay(e.start);
      if (onTimeline === undefined || date < today || (onTimeline && held.has(date))) continue;
      ahead.push(day(date, DEADLINE_TYPE_LABELS[e.deadlineType], { exportable: !NEVER_EXPORTED.has(e.deadlineType) }));
    }
  }
  return { cases, ahead: ahead.sort((a, b) => a.date.localeCompare(b.date)), past: past.sort((a, b) => b.date.localeCompare(a.date)) };
}

/** What the full calendar says of one of the person's own cases, beyond the deadline itself. */
export interface CalendarCaseWords {
  /** The name the calendar's own rows give it, when there's more than one case to tell apart. */
  ownName?: string;
  /** For a road with no PERM stages: the step it's at, as a sentence. */
  ownStep?: string;
}

export function calendarCaseWords(rows: readonly AccountCase[]): Map<string, CalendarCaseWords> {
  const live = liveCases(rows);
  const many = manyCases(live as WhoseRow[]);
  return new Map(
    live.map((row) => {
      const words: CalendarCaseWords = {};
      if (many) words.ownName = caseNameOf(row as WhoseRow, live as WhoseRow[]).title;
      if (caseTypeOf(row as Parameters<typeof caseTypeOf>[0]) === "green-card" && caseBasisOf(row as { caseBasis?: CaseBasis }) !== "employment") {
        const now = myCaseRoad(row as Parameters<typeof myCaseRoad>[0]).steps.find((s) => s.state === "now");
        const filed = now?.dates.find((d) => d.label === "Filed")?.value;
        if (now) words.ownStep = `Now at ${now.title}${filed ? `, filed ${format(parseISO(String(filed)), "MMM d, yyyy")}` : ""}.`;
      }
      return [String(row._id), words];
    }),
  );
}
