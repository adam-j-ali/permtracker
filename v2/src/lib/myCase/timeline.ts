/**
 * A person's own road laid out by date for the waiting side's timeline: one row per step of their road (road.ts), a bar
 * from the day it was filed to the day it was decided (an open one runs to today), the step's appointments marked on its
 * row, and every dated event in order. The span runs from the first month with a date to two months past today or the
 * last date, whichever is later. Days are ISO strings throughout; nothing here reads a clock but the `today` it's given.
 */
import { noticeLabel, noticeStep, type AccountNotice, type NoticeStep } from "@/lib/uscis/accountNotices";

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
  /** A notice from the person's own USCIS account, in USCIS's own words: shown as written. */
  fromAccount?: boolean;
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

/** The road step a notice's step is on this timeline (the petition is one step, an I-130 or an I-140). */
const NOTICE_ROW: Record<NoticeStep, MyRoadStep["key"]> = { i130: "petition", i140: "petition", i485: "adjustment", asylum: "asylum" };

/**
 * The notices the person's own USCIS account lists for the case (`accountNotices`, from convex/uscisAccountReads.ts
 * `noticesMine`, never a saved field), by the step their form is on, labelled as from their account.
 */
function accountMarks(c: Record<string, unknown>, key: MyRoadStep["key"]): TimelineMark[] {
  const list = Array.isArray(c.accountNotices) ? (c.accountNotices as AccountNotice[]) : [];
  return list.flatMap((n) => {
    const step = noticeStep(n.form);
    return step && NOTICE_ROW[step] === key && /^\d{4}-\d{2}-\d{2}$/.test(n.on) ? [{ label: noticeLabel(n), date: n.on }] : [];
  });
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
    const marks = [
      ...s.dates.filter((d) => d.value && (!span || (d.field !== span[0] && d.field !== span[1]))).map((d) => ({ label: d.label, date: d.value as string })),
      ...accountMarks(c, s.key),
    ].sort((a, b) => a.date.localeCompare(b.date));
    return { key: s.key, title: s.title, state: s.state, bar, marks };
  });
  const events: TimelineEvent[] = road.steps
    .flatMap((s) => [
      ...s.dates.filter((d) => d.value).map((d) => ({ label: d.label, step: s.title, date: d.value as string, ahead: (d.value as string) > today })),
      ...accountMarks(c, s.key).map((m) => ({ label: m.label, step: s.title, date: m.date, ahead: false, fromAccount: true })),
    ])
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

/**
 * The person's own H-1B by date, the road's shape: the LCA (filed to certified), the I-129 petition (filed to approved)
 * and the time in status (start to end), with the six-year limit marked on the last row.
 */
export function visaTimeline(c: Record<string, unknown>, today: string, sixYearsEnd: string | null): MyTimeline {
  const d = (f: string): string | null => (typeof c[f] === "string" && (c[f] as string) !== "" ? (c[f] as string) : null);
  const span = (start: string | null, end: string | null): TimelineBar | null => (start ? { start, end: end ?? today, open: !end } : null);
  const status = span(d("h1bStartDate"), d("h1bEndDate") && d("h1bEndDate")! < today ? d("h1bEndDate") : null);
  const rows: TimelineRow[] = [
    { key: "lca" as TimelineRow["key"], title: "LCA", state: d("lcaCertificationDate") ? "done" : d("lcaFilingDate") ? "now" : "ahead", bar: span(d("lcaFilingDate"), d("lcaCertificationDate")), marks: [] },
    { key: "i129" as TimelineRow["key"], title: "I-129 petition", state: d("h1bApprovalDate") ? "done" : d("h1bFilingDate") ? "now" : "ahead", bar: span(d("h1bFilingDate"), d("h1bApprovalDate")), marks: [] },
    {
      key: "status" as TimelineRow["key"],
      title: "In H-1B status",
      state: status ? (status.open ? "now" : "done") : "ahead",
      bar: status,
      marks: [
        ...(d("h1bEndDate") && d("h1bEndDate")! >= today ? [{ label: "Status ends", date: d("h1bEndDate")! }] : []),
        ...(sixYearsEnd ? [{ label: "Six-year limit", date: sixYearsEnd }] : []),
      ],
    },
  ];
  const labelled: [string, string, string][] = [
    ["lcaFilingDate", "LCA filed", "LCA"],
    ["lcaCertificationDate", "LCA certified", "LCA"],
    ["h1bFilingDate", "I-129 filed", "I-129 petition"],
    ["h1bApprovalDate", "I-129 approved", "I-129 petition"],
    ["h1bStartDate", "Status started", "In H-1B status"],
    ["h1bEndDate", "Status ends", "In H-1B status"],
  ];
  const events: TimelineEvent[] = labelled
    .flatMap(([f, label, step]) => (d(f) ? [{ label, step, date: d(f)!, ahead: d(f)! > today }] : []))
    .sort((a, b) => a.date.localeCompare(b.date));
  const first = events[0]?.date ?? today;
  const last = [events.at(-1)?.date ?? today, sixYearsEnd ?? today].sort().at(-1)!;
  const fromMonth = month(first < today ? first : today);
  const toMonth = addMonths(month(last > today ? last : today), 2);
  const months: string[] = [];
  for (let m = fromMonth; m <= toMonth; m = addMonths(m, 1)) months.push(m);
  return { from: `${fromMonth}-01`, to: lastDay(toMonth), months, rows, events };
}

