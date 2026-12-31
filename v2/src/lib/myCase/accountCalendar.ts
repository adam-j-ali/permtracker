/**
 * Every live case an account keeps, on one calendar: the person's own roads, their H-1B and H-2 cases and each family
 * member's. A day is never worked out here. It's read from the engine that owns it: the case's timeline (myTimeline,
 * ownVisaTimeline, seasonalTimeline), its deadlines (roadDeadlines), and the calendar page's own events, which hold the
 * days no timeline step does (OPT's unemployment limit and school reports, day 150 on the asylum clock).
 */
import { K1_MARRY_LABEL } from "@convex/lib/k1Road";
import { todoLabel } from "@convex/lib/todos";
import { askLabel } from "@convex/lib/clientAsks";
import { format, parseISO } from "date-fns";
import { caseTypeOf } from "@convex/lib/perm/workVisa";
import { caseBasisOf, type CaseBasis } from "@convex/lib/perm/greenCard";
import { goalUnknown, myCaseRoad } from "@/lib/myCase/road";
import { roadCaseOf } from "@/lib/myCase/roadCase";
import { caseToCalendarEvents } from "@/lib/calendar/event-mapper";
import { toCalendarCaseData, type CalendarQueryRow } from "@/lib/calendar/fromQuery";
import { DEADLINE_TYPE_LABELS, SILENT_UPDATE_LABEL, type DeadlineType } from "@/lib/calendar/types";
import { roadDeadlines } from "@/lib/greenCard/doNow";
import { localDay } from "@/lib/readerToday";

import { myTimeline, ownVisaTimeline, seasonalTimeline, type MyTimeline, type TimelineEvent } from "./timeline";
import { caseNameOf, heldCases, manyCases, type CaseName, type WhoseRow } from "./whose";
import { calendarCaseRow } from "@convex/lib/caseDates";
import { sharedCasePath } from "@convex/lib/clientCaseLinks";
import { lowerFirst } from "@convex/lib/format";
import { takesVisaNumber } from "@convex/lib/road/visaFinalAction";

export type AccountCase = Record<string, unknown> & { _creationTime: number };

/** A case a firm shares with the account (convex/clientCaseLinks.ts sharedDates), as its own page reads it. */
export interface SharedCalendarCase {
  linkId: string;
  title: string;
  sharedBy: string;
  acceptedAt: number;
  case: object;
}

/** What a firm asks for on one case it shares with the account (convex/clientAsks.ts mine). */
export interface AskedCase {
  linkId: string;
  title: string;
  sharedBy: string;
  asks: readonly { id: string; words: string; day: string }[];
}

/** A case's asks as a row of the full calendar: nothing on it but them, so no date of the case is drawn twice. */
export function askCalendarRow(a: AskedCase): CalendarQueryRow {
  return { id: a.linkId, employerName: a.title, beneficiaryIdentifier: "", positionTitle: "", caseStatus: "i140", progressStatus: "filed", asks: a.asks } as unknown as CalendarQueryRow;
}

export interface CalendarCase {
  /** The case's id, or a shared case's link. */
  id: string;
  row: AccountCase;
  /** The page that opens it. */
  href: string;
  /** Which case, when the account keeps more than one; null when there's nothing to tell apart. */
  of: CaseName | null;
}

export interface CalendarDay {
  key: string;
  caseId: string;
  /** The page of the case it's on. */
  href: string;
  date: string;
  words: string;
  /** Something to do by the day, never just a date. */
  due: boolean;
  /** Something a law firm asked for by this day: to do, never a legal deadline. */
  ask?: boolean;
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
    const key = `${d.caseId}|${d.date}|${d.due}|${d.ask === true}`;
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
  marryBy: true,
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
  "marryBy", "dacaRenewalOpens", "dacaEnds", "tpsReregistrationOpens", "tpsReregistrationCloses", "tpsEnds", "asylumWorkPermitOpens",
]);
const PRIVATE_ROADS: ReadonlySet<unknown> = new Set(["asylum", "tps", "daca"]);

/** A last day to act: missed, it isn't something that happened. */
const isLastDay = (label: string) => label === K1_MARRY_LABEL || /^Last day to |\bdue$/i.test(label);
/** A day that's still to come on the day itself: a last day, an appointment, an end. A filing dated today has happened. */
const comesOnTheDay = (label: string) => label === K1_MARRY_LABEL || /^Last day |\bdue$|interview|biometrics|\bends$|\bexpires$/i.test(label);

/**
 * An event in a few words: "PERM: certified". A label that already names its form ("I-129 filed", "LCA certified",
 * "H-1B status ends") stands alone, and a form's or an agency's capitals ("DS-260 sent", "NVC case created") are never lowered.
 */
function eventWords(e: Pick<TimelineEvent, "label" | "step">): string {
  const form = e.step.replace(/^In /, "").split(" ")[0] ?? "";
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

/**
 * A shared case as a row of the calendar. The country of birth stays with the firm, so one that takes a visa number
 * reads as if the bulletin couldn't be (`visaUnread`): its pending I-485 is never dated here.
 */
function sharedRow(s: SharedCalendarCase): AccountCase {
  return { ...(s.case as Record<string, unknown>), _creationTime: s.acceptedAt, ...(takesVisaNumber(s.case) ? { visaUnread: true } : {}) };
}

/** The same case as a row of the full calendar (convex/calendar.ts), its days read by the same rules. */
export function sharedCalendarRow(s: SharedCalendarCase): CalendarQueryRow {
  return calendarCaseRow({ ...s.case, _id: s.linkId } as unknown as Parameters<typeof calendarCaseRow>[0]);
}

/** What the full calendar says of a shared case: whose it is, and the page that opens it. */
export const sharedCaseName = (s: Pick<SharedCalendarCase, "title" | "sharedBy">) => `${s.title}, shared by ${s.sharedBy}`;

/** The numbers an agency gave a case: two cases with one in common are the same filing. */
const FILING_NUMBERS = ["caseNumber", "pwdCaseNumber", "eta9089CaseNumber", "i140ReceiptNumber", "i130ReceiptNumber", "i485ReceiptNumber"] as const;
const numbersOf = (c: Record<string, unknown>) => FILING_NUMBERS.map((f) => c[f]).filter((n): n is string => typeof n === "string" && n.trim() !== "").map((n) => n.replace(/[^a-z0-9]/gi, "").toUpperCase());

/**
 * `shared` are the cases a firm shares with the account: their dates come after its own, each naming the case and who
 * shares it, and none is offered for Google Calendar. A day the account's own copy of that filing has already is said
 * once, on its own.
 */
export function accountCalendar(
  rows: readonly AccountCase[],
  calendarRows: readonly CalendarQueryRow[],
  today: string,
  shared: readonly SharedCalendarCase[] = [],
  asked: readonly AskedCase[] = [],
): { cases: CalendarCase[]; ahead: CalendarDay[]; past: CalendarDay[] } {
  const live = liveCases(rows);
  const many = manyCases(live as WhoseRow[]) || shared.length > 0;
  const held = [
    ...live.map((row) => ({ id: String(row._id), row, href: `/cases/${row._id}`, of: many ? caseNameOf(row as WhoseRow, live as WhoseRow[]) : null, own: true })),
    ...shared
      .map((s) => ({ id: s.linkId, row: sharedRow(s), href: sharedCasePath(s.linkId), of: { title: sharedCaseName(s), named: true }, own: false }))
      .filter((s) => s.row.caseStatus !== "closed"),
  ];
  const onCalendar = new Map([...calendarRows, ...shared.map(sharedCalendarRow)].map((r) => [String(r.id), r]));
  const ownDays = new Set<string>();
  const cases: CalendarCase[] = [];
  const ahead: CalendarDay[] = [];
  const past: CalendarDay[] = [];
  for (const { id, row, href, of, own } of held) {
    const visa = visaTimelineOf(row, today);
    cases.push({ id, row, href, of });
    const day = (date: string, words: string, part: { due?: boolean; exportable?: boolean } = {}): CalendarDay => ({
      key: `${id}|${date}|${words}`, caseId: id, href, date, words, due: part.due ?? false, exportable: own && (part.exportable ?? !PRIVATE_ROADS.has(row.caseBasis)), of,
    });
    const numbers = numbersOf(row);
    const add = (list: CalendarDay[], d: CalendarDay) => {
      const same = numbers.map((n) => `${n}|${d.date}|${d.words}`);
      if (own) same.forEach((k) => ownDays.add(k));
      else if (same.some((k) => ownDays.has(k))) return;
      list.push(d);
    };
    const events = (visa ?? myTimeline(row, today)).events;
    // An H-1B's request for evidence is on its own timeline already.
    const deadlines = caseTypeOf(row as Parameters<typeof caseTypeOf>[0]) !== "h1b" && row.ownVisa !== true ? roadDeadlines(row as Parameters<typeof roadDeadlines>[0], today) : [];
    const dueOn = new Set(deadlines.map((d) => d.due));
    for (const e of events) {
      // A last day that's something to do by then is said once, as that.
      if (isLastDay(e.label) && dueOn.has(e.date)) continue;
      // The day to marry by stays in the app (convex/lib/perm/deadlines/k1Deadlines.ts).
      const d = day(e.date, !visa && e.phrase ? e.phrase : eventWords(e), e.label === K1_MARRY_LABEL ? { exportable: false } : {});
      if (e.ahead || (e.date === today && comesOnTheDay(e.label))) add(ahead, d);
      else if (!isLastDay(e.label)) add(past, d);
    }
    for (const d of deadlines) add(ahead, day(d.due, d.what, { due: true }));
    const shown = onCalendar.get(id);
    const onRoad = new Set(events.map((e) => e.date));
    for (const e of shown ? caseToCalendarEvents(toCalendarCaseData(shown)) : []) {
      const onTimeline = PERSON_DAYS[e.deadlineType];
      const date = localDay(e.start);
      if (onTimeline === undefined || date < today || (onTimeline && onRoad.has(date))) continue;
      add(ahead, day(date, DEADLINE_TYPE_LABELS[e.deadlineType], { exportable: !NEVER_EXPORTED.has(e.deadlineType) }));
    }
    // The days the person's saved USCIS account showed an update: finished, never offered to another calendar.
    for (const u of shown?.updateDays ?? []) add(past, day(u.date, u.silent ? SILENT_UPDATE_LABEL : DEADLINE_TYPE_LABELS.uscisUpdate, { exportable: false }));
    // The person's own to-dos, a late one too, never offered to another calendar.
    for (const t of shown?.todos ?? []) add(ahead, day(t.day, todoLabel(t.words), { due: true, exportable: false }));
  }
  // A late one stays with what's coming up, as a to-do does. It never goes to another calendar.
  for (const a of asked) {
    for (const { id, words, day } of a.asks) {
      ahead.push({ key: `${a.linkId}|ask|${id}`, caseId: a.linkId, href: sharedCasePath(a.linkId), date: day, words: askLabel(words), due: false, ask: true, exportable: false, of: { title: sharedCaseName(a), named: true } });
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
  /** Where a shared case opens. */
  href?: string;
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
        if (now && !goalUnknown(row as Parameters<typeof goalUnknown>[0])) words.ownStep = `Now at ${now.title}${filed ? `, filed ${format(parseISO(String(filed)), "MMM d, yyyy")}` : ""}.`;
      }
      return [String(row._id), words];
    }),
  );
}
