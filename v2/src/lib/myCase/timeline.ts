/**
 * A person's own road laid out by date for the waiting side's timeline: one row per step of their road (road.ts), a bar
 * from the day it was filed to the day it was decided (an open one runs to today), the step's appointments marked on its
 * row, and every dated event in order. The span runs from the first month with a date to two months past today or the
 * last date, whichever is later. Days are ISO strings throughout; nothing here reads a clock but the `today` it's given.
 */
import { myCaseRoad, type MyRoadStep } from "./road";

export interface TimelineBar {
  start: string;
  end: string;
  /** Still pending: the bar runs to today. */
  open: boolean;
}

export interface TimelineMark {
  label: string;
  date: string;
}

export interface TimelineRow {
  key: MyRoadStep["key"];
  title: string;
  state: MyRoadStep["state"];
  bar: TimelineBar | null;
  marks: TimelineMark[];
}

export interface TimelineEvent {
  label: string;
  step: string;
  date: string;
  /** After today: an appointment still to come. */
  ahead: boolean;
}

export interface MyTimeline {
  from: string;
  to: string;
  months: string[];
  rows: TimelineRow[];
  events: TimelineEvent[];
}

/** Each step's opening and closing fields; every other date of the step is a mark on its row. */
const SPAN: Partial<Record<MyRoadStep["key"], [string, string]>> = {
  pwd: ["pwdFilingDate", "pwdDeterminationDate"],
  perm: ["eta9089FilingDate", "eta9089CertificationDate"],
  petition: ["i140FilingDate", "i140ApprovalDate"],
  adjustment: ["i485FilingDate", "i485ApprovalDate"],
  consulate: ["nvcReceivedDate", "visaIssuedDate"],
};

const month = (iso: string) => iso.slice(0, 7);

function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

function lastDay(ym: string): string {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ym}-${String(d).padStart(2, "0")}`;
}

export function myTimeline(c: Record<string, unknown>, today: string): MyTimeline {
  const road = myCaseRoad(c);
  // The petition of a family case keeps its dates in the I-130 fields.
  const family = c.caseBasis === "family";
  const rows: TimelineRow[] = road.steps.map((s) => {
    const span = s.key === "petition" && family ? (["i130FilingDate", "i130ApprovalDate"] as [string, string]) : SPAN[s.key];
    const byField = new Map(s.dates.map((d) => [d.field, d] as const));
    const start = span ? byField.get(span[0])?.value ?? null : null;
    const end = span ? byField.get(span[1])?.value ?? null : null;
    const bar: TimelineBar | null = start ? { start, end: end ?? today, open: !end } : null;
    const marks = s.dates
      .filter((d) => d.value && (!span || (d.field !== span[0] && d.field !== span[1])))
      .map((d) => ({ label: d.label, date: d.value as string }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return { key: s.key, title: s.title, state: s.state, bar, marks };
  });
  const events: TimelineEvent[] = road.steps
    .flatMap((s) => s.dates.filter((d) => d.value).map((d) => ({ label: d.label, step: s.title, date: d.value as string, ahead: (d.value as string) > today })))
    .sort((a, b) => a.date.localeCompare(b.date));

  const first = events[0]?.date ?? today;
  const last = events.at(-1)?.date ?? today;
  const fromMonth = month(first < today ? first : today);
  const lastMonth = month(last > today ? last : today);
  const toMonth = addMonths(lastMonth, 2);
  const months: string[] = [];
  for (let m = fromMonth; m <= toMonth; m = addMonths(m, 1)) months.push(m);
  return { from: `${fromMonth}-01`, to: lastDay(toMonth), months, rows, events };
}
