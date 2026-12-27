/**
 * A person's own road laid out by date for the waiting side's timeline: one row per step of their road (road.ts), a bar
 * from the day it was filed to the day it was decided (an open one runs to today), the step's appointments marked on its
 * row, and every dated event in order. The span runs from the first month with a date to two months past today or the
 * last date, whichever is later. Days are ISO strings throughout; nothing here reads a clock but the `today` it's given.
 */
import { daysBetween } from "@convex/lib/time";
import { noticeLabel, noticeStep, type AccountNotice, type NoticeStep } from "@/lib/uscis/accountNotices";
import { ASYLUM_COURT_LABELS } from "@convex/lib/asylumCourt";
import { claimDecidedOn, type CaseOutcomeFacts } from "@convex/lib/caseOutcomes";
import { accountUpdatesOn, receiptThing, type AccountUpdateLine } from "@/lib/uscis/accountUpdates";
import { dacaWindowEvents } from "@convex/lib/daca";
import { h4RenewalEvents } from "@convex/lib/h4Road";
import { i751WindowEvents } from "@convex/lib/i751Road";
import { k1MarryEvents } from "@convex/lib/k1Road";
import { n400EligibilityEvents } from "@convex/lib/naturalization";
import { designationEvents } from "@convex/lib/tps";
import { sixYearEnd } from "@convex/lib/perm/calculators/h1b";
import { laterDenialOn, petitionRevokedOn } from "@convex/lib/laterDecisions";
import { h1bDeniedOn } from "@convex/lib/perm/workVisa";
import { REQUEST_NOTICE_NAMES } from "@convex/lib/perm/rfeForms";
import { noticeEvents, type CaseRoadStepId } from "@convex/lib/road/caseRoadView";
import { pwdBearingFromCase, recruitmentDaysOf, recruitmentStanding } from "@/lib/perm";
import { extraStepEvents, permFilingEvents } from "@convex/lib/road/recruitmentDays";
import { h1bRequests, h1bSteps, type H1bStep } from "@convex/lib/road/h1bSteps";

import { myCaseRoad, type MyRoadStep } from "./road";
import { seasonalSteps } from "./seasonalSteps";
import { lowerFirst } from "@convex/lib/format";
import { POSTED_STEP } from "@/lib/postedSteps";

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
  /** Each receipt on the step with updates saved from the person's own USCIS account, newest first. */
  updates?: StepUpdates[];
}

/** One receipt's saved account updates on its step: what it's for ("I-485") and its lines. */
export interface StepUpdates {
  field: string;
  thing: string;
  lines: readonly AccountUpdateLine[];
}

export interface TimelineEvent {
  label: string;
  /** The case's own field the date is saved in; none on a notice or a day worked out. */
  field?: string;
  step: string;
  date: string;
  /** After today: an appointment still to come. */
  ahead: boolean;
  /** A notice from the person's own USCIS account, in USCIS's own words: shown as written. */
  fromAccount?: boolean;
  /** The event said whole where its label already is ("LCA filed"); otherwise the path says it with its step. */
  phrase?: string;
}

export interface MyTimeline {
  from: string;
  to: string;
  months: string[];
  rows: TimelineRow[];
  events: TimelineEvent[];
}

/** Each step's opening and closing fields; every other date of the step is a mark on its row. */
export const SPAN: Partial<Record<MyRoadStep["key"], [string, string]>> = {
  // The work permit filed on the I-589 is a mark on its row, never its end.
  asylum: ["i589FilingDate", "asylumDecisionDate"],
  pwd: ["pwdFilingDate", "pwdDeterminationDate"],
  perm: ["eta9089FilingDate", "eta9089CertificationDate"],
  petition: ["i140FilingDate", "i140ApprovalDate"],
  adjustment: ["i485FilingDate", "i485ApprovalDate"],
  consulate: ["nvcReceivedDate", "visaIssuedDate"],
  tpsWorkPermit: ["eadFilingDate", "eadApprovalDate"],
  dacaWorkPermit: ["eadFilingDate", "eadApprovalDate"],
  k1GreenCard: ["i485FilingDate", "i485ApprovalDate"],
};

/** Recruitment is several steps at once: it runs from the first one's day to the last one's, once every day is in. */
function recruitmentSpan(c: Record<string, unknown>): { start: string | null; end: string | null } {
  const { parts, overOn } = recruitmentStanding(recruitmentDaysOf(c));
  return { start: parts.flatMap((p) => p.from ?? []).sort()[0] ?? null, end: overOn ?? null };
}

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
    return step && NOTICE_ROW[step] === key && /^\d{4}-\d{2}-\d{2}$/.test(n.on) ? [{ label: noticeLabel(n, c.accountNoticesOfClient === true), date: n.on }] : [];
  });
}

/** An immigration judge's days on an asylum claim: the decision, and the day a higher court sent it back. */
function judgeMarks(c: Record<string, unknown>): TimelineMark[] {
  const { asylumJudgeDecisionDate: decided, asylumRemandDate: remanded } = c as CaseOutcomeFacts;
  return [
    ...(decided ? [{ label: "Judge's decision", date: decided }] : []),
    ...(remanded ? [{ label: ASYLUM_COURT_LABELS.asylumRemandDate, date: remanded }] : []),
  ];
}

/**
 * The days beside a step that none of its fields holds, read from what the case has: recruitment's extra steps, the
 * first and last day a PERM can be filed, a TPS road's designation and a DACA road's renewal window on their last step, a naturalization road's first
 * day to file on its first, and an I-751 road's 90 days to file on its first.
 */
function workedOutMarks(c: Record<string, unknown>, key: MyRoadStep["key"]): TimelineMark[] {
  if (key === "asylum") return judgeMarks(c);
  if (key === "recruitment") return extraStepEvents(c);
  if (key === "perm") return permFilingEvents(c);
  if (key === "tpsReregistration" && c.caseBasis === "tps") return designationEvents(c);
  // A DACA road's last step: the renewal window USCIS recommends (convex/lib/daca.ts); its end date is the step's own.
  if (key === "dacaRenewal" && c.caseBasis === "daca") return dacaWindowEvents(c);
  if (key === "n400Filed" && c.caseBasis === "n400") return n400EligibilityEvents(c);
  // An H-4 road's renewal: the first day it can be filed; the card's end is the step's own date (convex/lib/h4Road.ts).
  if (key === "h4Renewal" && c.caseBasis === "h4") return h4RenewalEvents(c).slice(0, -1);
  // A K-1 road's wedding: the day to marry by, until it's in (convex/lib/k1Road.ts).
  if (key === "k1Wedding" && c.caseBasis === "k1") return k1MarryEvents(c);
  // An I-751 road's first step: the 90 days to file and the day the conditional card ends (convex/lib/i751Road.ts).
  if (key === "i751Filed" && c.caseBasis === "i751") return i751WindowEvents(c);
  return [];
}

/** The one road's step for a timeline row whose own id differs. */
const ROAD_STEP = (key: MyRoadStep["key"], family: boolean): CaseRoadStepId =>
  key === "petition" ? (family ? "i130" : "i140") : key === "adjustment" ? "i485" : (key as CaseRoadStepId);

/**
 * What the agency asked on the way (DOL's request for information, USCIS's request for evidence) and the day it was
 * answered, by the one road's own rule: marks on the step's row, since the calendar has its own list of them. A request
 * the person's USCIS account lists the same day is said once, as theirs.
 */
function requestMarks(c: Record<string, unknown>, key: MyRoadStep["key"]): TimelineMark[] {
  const listed = new Set(accountMarks(c, key).map((m) => m.date));
  return noticeEvents(c as Parameters<typeof noticeEvents>[0], ROAD_STEP(key, c.caseBasis === "family")).filter((e) => !listed.has(e.date));
}

/**
 * The updates saved from the person's own USCIS account for each receipt on a step (`accountUpdates`, placed by
 * src/lib/uscis/accountUpdates.ts): beside the step, never among its dates, so a run of them never moves the road's
 * own dating.
 */
function stepUpdates(c: Record<string, unknown>, s: MyRoadStep): StepUpdates[] {
  const saved = accountUpdatesOn(c) as Record<string, readonly AccountUpdateLine[] | undefined>;
  return s.numbers.flatMap((n) => {
    const lines = n.value ? saved[n.field] : undefined;
    return lines && lines.length > 0 ? [{ field: n.field, thing: receiptThing(n.label), lines }] : [];
  });
}

/**
 * A step's days, less the wage determination's last one once recruitment began inside it: from then on it limits
 * nothing (20 CFR 656.40(c), pwdValidity.ts), so it's no day to wait for.
 */
function daysOn(c: Record<string, unknown>, s: MyRoadStep): { field: string; label: string; date: string }[] {
  const settled = pwdBearingFromCase(recruitmentDaysOf(c)) === "began-inside";
  return s.dates.flatMap((d) => (d.value && !(settled && d.field === "pwdExpirationDate") ? [{ field: d.field, label: d.label, date: d.value }] : []));
}

export function myTimeline(c: Record<string, unknown>, today: string): MyTimeline {
  const road = myCaseRoad(c);
  // The petition of a family case keeps its dates in the I-130 fields.
  const family = c.caseBasis === "family";
  const rows: TimelineRow[] = road.steps.map((s) => {
    const span = s.key === "petition" && family ? (["i130FilingDate", "i130ApprovalDate"] as [string, string]) : SPAN[s.key];
    const byField = new Map(s.dates.map((d) => [d.field, d] as const));
    const start = span ? byField.get(span[0])?.value ?? null : s.key === "recruitment" ? recruitmentSpan(c).start : null;
    // A step a denial stopped ends on its denial (road.ts shows that date on the step only once the case holds it).
    const denied = s.state === "stopped" ? (s.dates.find((d) => /DenialDate$/.test(d.field) && d.value) ?? null) : null;
    // An asylum claim ends on the day it was decided, the office's or a judge's; a referral to a judge leaves it running.
    const end =
      s.key === "asylum"
        ? claimDecidedOn(c)
        : (denied?.value ?? (span ? byField.get(span[1])?.value ?? null : s.key === "recruitment" ? recruitmentSpan(c).end : null));
    // A finished step whose closing day isn't saved isn't still running: no bar to today, its start shown as a date.
    const undatedEnd = s.state === "done" && !end;
    const bar: TimelineBar | null = start && !undatedEnd ? { start, end: end ?? today, open: !end } : null;
    const marks = [
      ...daysOn(c, s)
        .filter((d) => d.field !== denied?.field && (!span || !bar || (d.field !== span[0] && (d.field !== span[1] || d.date !== end))))
        .map(({ label, date }) => ({ label, date })),
      ...accountMarks(c, s.key),
      ...requestMarks(c, s.key),
      ...workedOutMarks(c, s.key),
    ].sort((a, b) => a.date.localeCompare(b.date));
    const updates = stepUpdates(c, s);
    return { key: s.key, title: s.title, state: s.state, bar, marks, ...(updates.length > 0 ? { updates } : {}) };
  });
  const events: TimelineEvent[] = road.steps
    .flatMap((s) => [
      ...daysOn(c, s).map((d) => ({ ...d, step: s.title, ahead: d.date > today })),
      ...accountMarks(c, s.key).map((m) => ({ label: m.label, step: s.title, date: m.date, ahead: false, fromAccount: true })),
      ...workedOutMarks(c, s.key).map((m) => ({ label: m.label, step: s.title, date: m.date, ahead: m.date > today, phrase: m.label })),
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

/** The person's own H-1B by date with its six-year limit read from the case (none when the case can't place it). */
export function ownVisaTimeline(c: Record<string, unknown>, today: string): MyTimeline {
  let sixYears: string | null = null;
  try {
    sixYears =
      typeof c.h1bFirstStatusDate === "string"
        ? sixYearEnd({ firstStatusDay: c.h1bFirstStatusDate, recapturedDays: typeof c.h1bRecapturedDays === "number" ? c.h1bRecapturedDays : 0 })
        : null;
  } catch {
    sixYears = null;
  }
  return visaTimeline(c, today, sixYears);
}

/**
 * The person's own H-1B by date, the road's shape: the LCA (filed to certified), the I-129 petition (filed to approved),
 * each request for evidence USCIS sent on it (received to answered, the due day marked while it waits) and the time in
 * status (start to end), with the six-year limit marked on the last row.
 */
export function visaTimeline(c: Record<string, unknown>, today: string, sixYearsEnd: string | null): MyTimeline {
  const d = (f: string): string | null => (typeof c[f] === "string" && (c[f] as string) !== "" ? (c[f] as string) : null);
  const span = (start: string | null, end: string | null): TimelineBar | null => (start ? { start, end: end ?? today, open: !end } : null);
  // A denied petition's dates are the stay it asked for, never time in status.
  const denied = h1bDeniedOn(c);
  const revoked = petitionRevokedOn(c);
  const began = d("h1bStartDate");
  // A revoked approval ends the time in status it gave.
  const status = span(denied || (revoked && began && began > revoked) ? null : began, revoked ?? (d("h1bEndDate") && d("h1bEndDate")! < today ? d("h1bEndDate") : null));
  const requests = h1bRequests(c).map((r, i) => ({ ...r, key: `rfe${i + 1}` as TimelineRow["key"], title: r.notice ? `N${REQUEST_NOTICE_NAMES[r.notice].slice(1)}` : i === 0 ? "Request for evidence" : `Request for evidence ${i + 1}` }));
  const [lca, petition, stay] = h1bSteps(c, today) as [H1bStep, H1bStep, H1bStep];
  const rows: TimelineRow[] = [
    { key: lca.key as TimelineRow["key"], title: lca.name, state: lca.state, bar: span(d("lcaFilingDate"), d("lcaCertificationDate")), marks: [] },
    { key: petition.key as TimelineRow["key"], title: petition.name, state: denied || revoked ? "stopped" : petition.state, bar: span(d("h1bFilingDate"), denied ?? d("h1bApprovalDate")), marks: [] },
    ...requests.map((r): TimelineRow => ({
      key: r.key,
      title: r.title,
      state: r.answered ? "done" : "now",
      bar: span(r.received, r.answered),
      marks: r.due && !r.answered ? [{ label: r.notice ? "Answer due" : "RFE answer due", date: r.due }] : [],
    })),
    {
      key: stay.key as TimelineRow["key"],
      title: stay.name,
      state: stay.state,
      bar: status,
      marks: [
        ...(!denied && !revoked && d("h1bEndDate") && d("h1bEndDate")! >= today ? [{ label: "H-1B status ends", date: d("h1bEndDate")! }] : []),
        ...(sixYearsEnd ? [{ label: "Six-year limit", date: sixYearsEnd }] : []),
      ],
    },
  ];
  const labelled: [string, string, string][] = [
    ["lcaFilingDate", "LCA filed", lca.name],
    ["lcaCertificationDate", "LCA certified", lca.name],
    ["h1bFilingDate", "I-129 filed", petition.name],
    ["h1bApprovalDate", "I-129 approved", petition.name],
    ["h1bDenialDate", "I-129 denied", petition.name],
    ["petitionRevokedDate", "I-129 approval revoked", petition.name],
    ...(denied
      ? []
      : ([
          ["h1bStartDate", "H-1B status started", stay.name],
          ["h1bEndDate", "H-1B status ends", stay.name],
        ] as [string, string, string][])),
  ];
  const dated = [
    ...labelled.flatMap(([field, label, step]) => (d(field) ? [{ label, step, date: d(field)!, field }] : [])),
    ...requests.flatMap((r) => [
      { label: "RFE received", step: r.title, date: r.received },
      ...(r.answered ? [{ label: "RFE answered", step: r.title, date: r.answered }] : r.due ? [{ label: "RFE answer due", step: r.title, date: r.due }] : []),
    ]),
  ];
  const events: TimelineEvent[] = dated
    .map((e) => ({ ...e, ahead: e.date > today, phrase: e.label }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const first = events[0]?.date ?? today;
  const last = [events.at(-1)?.date ?? today, sixYearsEnd ?? today].sort().at(-1)!;
  const fromMonth = month(first < today ? first : today);
  const toMonth = addMonths(month(last > today ? last : today), 2);
  const months: string[] = [];
  for (let m = fromMonth; m <= toMonth; m = addMonths(m, 1)) months.push(m);
  return { from: `${fromMonth}-01`, to: lastDay(toMonth), months, rows, events };
}

/** A worker's own H-2A, H-2B or CW-1 case by date: DOL's certification, then the employer's petition with USCIS. */
export function seasonalTimeline(c: Record<string, unknown>, today: string): MyTimeline {
  const d = (f: string): string | null => (typeof c[f] === "string" && c[f] !== "" ? (c[f] as string) : null);
  const steps = seasonalSteps(c);
  const dates = {
    certification: [["h2ApplicationDate", "Filed"], ["h2CertificationDate", "Certified"]],
    petition: [["h2PetitionFilingDate", "Filed"], ["h2PetitionApprovalDate", "Approved"], ["h2PetitionDenialDate", "Denied"], ["petitionRevokedDate", "Approval revoked"]],
  } as const;
  const refused = laterDenialOn("h2PetitionDenialDate", c);
  const denied = steps[0]!.state === "now" ? d("h2DenialDate") : null;
  const ended = { certification: denied, petition: refused } as const;
  const stopped = { certification: !!denied, petition: !!(refused || petitionRevokedOn(c)) } as const;
  const rows = steps.map((s): TimelineRow => {
    const [start, decided] = dates[s.key].map(([f]) => d(f));
    const end = ended[s.key] ?? decided;
    const bar = start && (end || s.state !== "done") ? { start, end: end ?? today, open: !end } : null;
    return { key: s.key as TimelineRow["key"], title: s.name, state: stopped[s.key] ? "stopped" : s.state, bar, marks: [] };
  });
  const events: TimelineEvent[] = steps
    .flatMap((s): TimelineEvent[] => dates[s.key].flatMap(([field, label]) => (d(field) ? [{ label, step: s.name, date: d(field)!, field, ahead: d(field)! > today }] : [])))
    .concat(d("h2DenialDate") ? [{ label: "Denied", step: steps.find((s) => s.state === "now")?.name ?? "Petition", date: d("h2DenialDate")!, field: "h2DenialDate", ahead: false }] : [])
    .sort((a, b) => a.date.localeCompare(b.date));
  const first = events[0]?.date ?? today;
  const last = events.at(-1)?.date ?? today;
  const fromMonth = month(first < today ? first : today);
  const toMonth = addMonths(month(last > today ? last : today), 2);
  const months: string[] = [];
  for (let m = fromMonth; m <= toMonth; m = addMonths(m, 1)) months.push(m);
  return { from: `${fromMonth}-01`, to: lastDay(toMonth), months, rows, events };
}

/** One dated event on the path: its words beside its step's name, and the whole phrase for a line out of context. */
export interface PathEvent {
  label: string;
  field?: string;
  date: string;
  ahead: boolean;
  fromAccount?: boolean;
  /** "PERM: certified", "LCA filed", a notice as USCIS wrote it: the event said on its own. */
  phrase: string;
}

export interface PathSpan {
  start: string;
  end: string;
  /** Still running: the span ends today. */
  open: boolean;
  days: number;
  /** Read from the dates around a step that has none of its own (the wait in line), never typed. */
  derived: boolean;
}

export interface PathStep {
  key: TimelineRow["key"];
  title: string;
  state: TimelineRow["state"];
  span: PathSpan | null;
  /** The step's dates in order, appointments still ahead included. */
  events: PathEvent[];
  /** Days from the last date before this step to its first, when the person waited between them. */
  gap: number | null;
  /** The step's receipts' updates from the person's own USCIS account (TimelineRow.updates). */
  updates?: StepUpdates[];
}

export interface TimelinePath {
  /** The scale's two ends (the timeline's own span), and a tick on each January 1 inside it. */
  from: string;
  to: string;
  years: string[];
  steps: PathStep[];
}

function phraseOf(e: { label: string; step: string; fromAccount?: boolean; phrase?: string }): string {
  if (e.phrase) return e.phrase;
  return e.fromAccount ? e.label : `${e.step}: ${lowerFirst(e.label)}`;
}

/**
 * The timeline as a path: the road's steps in order, each with its span (filed to decided, or to today while open),
 * its dates, and the wait before it. The wait in line has no date of its own, so its span runs from the last date
 * before it to the first after it (to today while the person is in it). Built from `myTimeline` or `visaTimeline`, so
 * both roads draw one way. `until` stretches the scale to a later day it must show (the end of a likely decision window).
 */
export function timelinePath(t: MyTimeline, today: string, { until }: { until?: string | null } = {}): TimelinePath {
  const known: string[] = [];
  const lastBefore = (day: string): string | null => known.filter((d) => d <= day).sort().at(-1) ?? null;
  const firstAfter = (rows: readonly TimelineRow[], day: string): string | null =>
    t.events
      .filter((e) => rows.some((r) => r.title === e.step) && e.date >= day)
      .map((e) => e.date)
      .sort()[0] ?? null;

  const steps: PathStep[] = t.rows.map((r, i) => {
    const seen = new Set<string>();
    const events: PathEvent[] = [
      ...t.events
        .filter((e) => e.step === r.title)
        .map((e) => ({ label: e.label, ...(e.field ? { field: e.field } : {}), date: e.date, ahead: e.ahead, fromAccount: e.fromAccount, phrase: phraseOf(e) })),
      // A mark the event list doesn't carry (the six-year limit) is still a date on its step.
      ...r.marks.map((m) => ({ label: m.label, date: m.date, ahead: m.date > today, phrase: m.label })),
    ]
      .filter((e) => {
        const k = `${e.label}|${e.date}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    // Two typed days in the wrong order are dates on their step, never a stretch of minus so many days.
    let span: PathSpan | null = r.bar && r.bar.end >= r.bar.start ? { ...r.bar, days: daysBetween(r.bar.start, r.bar.end), derived: false } : null;
    if (!span && r.key === "line" && (r.state === "now" || r.state === "done")) {
      const start = lastBefore(today);
      const end = r.state === "now" ? today : start ? firstAfter(t.rows.slice(i + 1), start) : null;
      if (start && end && end > start) span = { start, end, open: r.state === "now", days: daysBetween(start, end), derived: true };
    }
    // A step of a road USCIS decides (fingerprints, an interview, the decision) runs from the day before it on the road:
    // that wait is the step, so it's a leg with its days, never two dates apart.
    if (!span && POSTED_STEP[r.key] && !SPAN[r.key] && (r.state === "now" || r.state === "done")) {
      const end = r.state === "now" ? today : (events.filter((e) => !e.ahead).at(-1)?.date ?? null);
      const start = end ? lastBefore(end) : null;
      if (start && end && end > start) span = { start, end, open: r.state === "now", days: daysBetween(start, end), derived: true };
    }
    const first = span?.start ?? events.find((e) => !e.ahead)?.date ?? null;
    const before = first ? lastBefore(first) : null;
    const wait = before && first ? daysBetween(before, first) : 0;
    known.push(...events.filter((e) => !e.ahead).map((e) => e.date));
    if (span?.derived) known.push(span.start, span.end);
    // A wait in line still running beside a later step (an I-485 filed while the date isn't read as current) already
    // covers the days before that step: its first date is known, so no second wait is counted before it.
    if (span?.derived && span.open) {
      const next = firstAfter(t.rows.slice(i + 1), span.start);
      if (next) known.push(next);
    }
    return { key: r.key, title: r.title, state: r.state, span, events, gap: wait > 0 ? wait : null, ...(r.updates ? { updates: r.updates } : {}) };
  });

  const to = until && until > t.to ? lastDay(addMonths(month(until), 1)) : t.to;
  const years: string[] = [];
  for (let y = Number(t.from.slice(0, 4)) + 1; `${y}-01-01` < to; y++) years.push(`${y}-01-01`);
  return { from: t.from, to, years, steps };
}

