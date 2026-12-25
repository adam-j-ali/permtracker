/**
 * Employers by their PERM cases outside DOL's normal queue: on hold, at RFI,
 * in supervised recruitment (all DOL's doing), or under appeal (the
 * employer's own filing after a denial). The pure half: parsing the document
 * the sweep writes, the two rankings the page prints, and the dated sentences.
 *
 * WHO ACTED IS PART OF EVERY SENTENCE. "DOL has pulled aside" over all of
 * these would be false: nearly half are appeals the employers filed
 * themselves. A status is DOL's word for where a case is; the page never
 * adds a reason DOL hasn't given.
 *
 * Why two rankings. Counts answer "who has the most cases held", which is
 * dominated by the biggest filers; share answers "whose queue is mostly
 * held", which is where a small employer with every case on hold shows.
 * Share is only ranked above a floor, because two of two is not a signal.
 * The database half is `src/lib/db/employerStages.ts`.
 */

import { formatDays, formatInt } from "../../convex/lib/format";
import { longDate as formatLongDate, monthYear } from "../../convex/lib/months";
import { daysBetween, MS_PER_DAY } from "../../convex/lib/time";

export const QUEUE_STATUS = "ANALYST REVIEW";
export const HOLD_STATUS = "APPLICATION ON HOLD";
/** An employer needs this many pending cases before its share is ranked. */
export const SHARE_FLOOR = 25;
export const EMPLOYER_STAGES_MAX_AGE_MS = 8 * MS_PER_DAY;

export interface EmployerStageRow {
  name: string;
  slug: string | null;
  pending: number;
  /** Pending cases at any status other than analyst review. */
  review: number;
  share: number;
  byStatus: Record<string, number>;
  /**
   * When the current hold began, read from this site's daily record. Present
   * only on employers with a case on hold, and only in docs written since
   * the field existed. `holdSince` is the entry day most held cases share,
   * `holdSinceCases` how many share it; `holdUndated` were never seen
   * entering, of which `holdBeforeLog` were already held when the record
   * began (the rest were already held when first recorded).
   */
  holdSince?: string | null;
  holdSinceCases?: number;
  holdUndated?: number;
  holdBeforeLog?: number;
  /**
   * The day DOL last certified one of its cases, on an employer with a case on hold: DOL's own decision day, or the day
   * our check first saw it (`lastCertifiedSeen`) where that's newer than its files. Absent when neither holds one.
   */
  lastCertified?: string;
  lastCertifiedSeen?: boolean;
}

/** One day DOL moved five or more of one employer's cases into or out of hold. */
export interface HoldMove {
  /** The Eastern day the sweep recorded it: the move's key, never its words. */
  date: string;
  /** The day or days DOL worked on it, oldest first (see `workedOn`). Absent in a doc from before Nov 12 2026. */
  worked?: string[];
  name: string;
  slug: string | null;
  dir: "on" | "off";
  /** Where the cases went: the hold itself for "on", the next status for "off". */
  to: string;
  n: number;
}

/**
 * One day a batch of one employer's cases was decided, well above its own
 * pace (see `decision_moves` in the ingest for the three rules). Dated by the
 * day this site recorded it. DOL certifies and denies; the employer withdraws.
 */
export interface DecisionMove {
  /** The Eastern day the sweep recorded it: the move's key, never its words. */
  date: string;
  /** The day or days DOL worked on it, oldest first (see `workedOn`). Absent in a doc from before Nov 12 2026. */
  worked?: string[];
  name: string;
  slug: string | null;
  to: "CERTIFIED" | "DENIED" | "WITHDRAWN";
  n: number;
}

/** An employer with more cases still in line, from months DOL has passed, than those months left for everyone. */
export interface BehindRow {
  name: string;
  slug: string | null;
  /** Its filings in those months, and how many are still in analyst review. */
  filed: number;
  waiting: number;
  /** How many would be, had its cases moved like everyone's from the same months. */
  expected: number;
}

/** The filing months from `from` up to DOL's month `front` ("YYYY-MM"), everyone's counts, and the slower employers. */
export interface BehindMonths {
  front: string;
  from: string;
  filed: number;
  waiting: number;
  employers: BehindRow[];
}

const MONTH = /^\d{4}-\d{2}$/;

/** The doc's `behind` part, or null when it's missing or malformed: the page then leaves its section out. */
function readBehind(v: unknown): BehindMonths | null {
  if (typeof v !== "object" || v === null) return null;
  const b = v as Record<string, unknown>;
  const row = (x: unknown): x is BehindRow => {
    const r = x as Record<string, unknown> | null;
    return typeof r === "object" && r !== null && typeof r.name === "string" && (r.slug === null || typeof r.slug === "string") &&
      isInt(r.filed) && isInt(r.waiting) && r.waiting <= r.filed && typeof r.expected === "number" && r.expected >= 0;
  };
  if (typeof b.front !== "string" || !MONTH.test(b.front) || typeof b.from !== "string" || !MONTH.test(b.from)) return null;
  if (!isInt(b.filed) || !isInt(b.waiting) || !Array.isArray(b.employers) || !b.employers.every(row)) return null;
  return { front: b.front, from: b.from, filed: b.filed, waiting: b.waiting, employers: b.employers };
}

export interface EmployerStagesDoc {
  asOf: string;
  pendingTotal: number;
  nationwide: Record<string, number>;
  minPending: number;
  employers: EmployerStageRow[];
  /** First day of this site's record of status changes, or null on an older doc. */
  logFrom: string | null;
  holdMoves: HoldMove[];
  /** Empty on a doc written before the field existed. */
  decisionMoves: DecisionMove[];
  /**
   * Every other employer with a case on hold: under the census's floor of pending cases, or past its cap. Null on a
   * doc written before the list existed (Dec 13 2026) or with a malformed list, and then no employer missing from
   * `employers` may be called "not on hold": a small employer with its cases held isn't in the census.
   */
  alsoHeld: EmployerStageRow[] | null;
  /** Employers slower than their filing months; null on a doc from before Dec 22 2026. */
  behind: BehindMonths | null;
}

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isIso = (v: unknown): v is string => typeof v === "string" && ISO.test(v);
const optInt = (v: unknown) => v === undefined || isInt(v);

function isRow(v: unknown): v is EmployerStageRow {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.name === "string" &&
    (r.slug === null || typeof r.slug === "string") &&
    isInt(r.pending) &&
    isInt(r.review) &&
    typeof r.share === "number" &&
    typeof r.byStatus === "object" &&
    r.byStatus !== null &&
    Object.values(r.byStatus as Record<string, unknown>).every(isInt) &&
    (r.holdSince === undefined || r.holdSince === null || isIso(r.holdSince)) &&
    (r.lastCertified === undefined || isIso(r.lastCertified)) &&
    optInt(r.holdSinceCases) &&
    optInt(r.holdUndated) &&
    optInt(r.holdBeforeLog)
  );
}

function isMove(v: unknown): v is HoldMove {
  if (typeof v !== "object" || v === null) return false;
  const m = v as Record<string, unknown>;
  return (
    isIso(m.date) &&
    typeof m.name === "string" &&
    m.name.length > 0 &&
    (m.slug === null || typeof m.slug === "string") &&
    (m.dir === "on" || m.dir === "off") &&
    typeof m.to === "string" &&
    isInt(m.n) &&
    isWorked(m.worked)
  );
}

/** `worked` is optional; when it's there it's one or two ISO days. */
function isWorked(v: unknown): boolean {
  return v === undefined || (Array.isArray(v) && v.length >= 1 && v.length <= 2 && v.every(isIso));
}

/**
 * The day or days DOL worked on a move, oldest first.
 *
 * A move's `date` is the day the sweep recorded it, and the 4 AM pass records the evening before's work: on Nov 11
 * 2026, a federal holiday, a batch dated by `date` read "DOL certified 76 of its cases, Nov 11". The sweep now
 * writes the day DOL worked beside it (`worked`), by the daily series' own rule. Every date a reader sees comes
 * from here; `date` stays the key a follower's "already heard" list holds, so no batch is mailed twice.
 */
export function workedOn(m: { date: string; worked?: string[] }): string[] {
  return m.worked && m.worked.length > 0 ? m.worked : [m.date];
}

/** The days in words: one day as `format` gives it, two joined by "and". */
export function workedLabel(days: readonly string[], format: (iso: string) => string): string {
  return days.map(format).join(" and ");
}

const DECISIONS = new Set(["CERTIFIED", "DENIED", "WITHDRAWN"]);

function isDecision(v: unknown): v is DecisionMove {
  if (typeof v !== "object" || v === null) return false;
  const m = v as Record<string, unknown>;
  return (
    isIso(m.date) &&
    typeof m.name === "string" &&
    m.name.length > 0 &&
    (m.slug === null || typeof m.slug === "string") &&
    typeof m.to === "string" &&
    DECISIONS.has(m.to) &&
    isInt(m.n) &&
    isWorked(m.worked)
  );
}

/** Null for anything stale or malformed; a partial document must not render as a whole one. */
export function parseEmployerStagesDoc(json: string, computedAt: number, now: number): EmployerStagesDoc | null {
  if (now - computedAt > EMPLOYER_STAGES_MAX_AGE_MS) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const d = parsed as Record<string, unknown>;
  if (
    !isIso(d.asOf) ||
    !isInt(d.pendingTotal) ||
    typeof d.nationwide !== "object" ||
    d.nationwide === null ||
    !Object.values(d.nationwide as Record<string, unknown>).every(isInt) ||
    !isInt(d.minPending) ||
    !Array.isArray(d.employers) ||
    !d.employers.every(isRow)
  ) {
    return null;
  }
  const nationwide = d.nationwide as Record<string, number>;
  // The doc must reconcile with itself, the same rule the sweep applies before writing.
  const summed = Object.values(nationwide).reduce((a, b) => a + b, 0);
  if (summed !== d.pendingTotal) return null;
  // The dates are context on top of the counts: a doc from before they
  // existed, or one whose moves failed to parse, still renders its counts.
  const moves = Array.isArray(d.holdMoves) && d.holdMoves.every(isMove) ? (d.holdMoves as HoldMove[]) : [];
  const decisions =
    Array.isArray(d.decisionMoves) && d.decisionMoves.every(isDecision)
      ? (d.decisionMoves as DecisionMove[])
      : [];
  return {
    asOf: d.asOf,
    pendingTotal: d.pendingTotal,
    nationwide,
    minPending: d.minPending,
    employers: d.employers as EmployerStageRow[],
    logFrom: isIso(d.logFrom) ? d.logFrom : null,
    holdMoves: moves,
    decisionMoves: decisions,
    alsoHeld: Array.isArray(d.alsoHeld) && d.alsoHeld.every(isRow) ? (d.alsoHeld as EmployerStageRow[]) : null,
    behind: readBehind(d.behind),
  };
}

/** "September 24, 2026" from an ISO date, with no time zone arithmetic. */
export function longDate(iso: string): string {
  return formatLongDate(iso) ?? iso;
}

/**
 * When an employer's current hold began, as a phrase, or null when it has no
 * case on hold or the doc carries no dates. Every clause is a count the record
 * supports; an undated case is never folded into a dated one.
 */
export function holdSincePhrase(row: EmployerStageRow, logFrom: string | null): string | null {
  const held = row.byStatus[HOLD_STATUS] ?? 0;
  if (held === 0 || row.holdUndated === undefined) return null;
  const dated = row.holdSince ? row.holdSinceCases ?? 0 : 0;
  const before = logFrom ? row.holdBeforeLog ?? 0 : 0;
  const firstSeen = (row.holdUndated ?? 0) - before;
  const otherDays = held - dated - (row.holdUndated ?? 0);
  const parts: string[] = [];
  if (dated > 0 && row.holdSince) {
    parts.push(dated === held ? `on hold since ${longDate(row.holdSince)}` : `${formatInt(dated)} on hold since ${longDate(row.holdSince)}`);
  }
  if (before > 0 && logFrom) {
    parts.push(
      before === held
        ? `on hold since before ${longDate(logFrom)}, when this site's record begins`
        : `${formatInt(before)} since before ${longDate(logFrom)}`,
    );
  }
  if (firstSeen > 0) parts.push(`${formatInt(firstSeen)} already on hold when first recorded`);
  if (otherDays > 0) parts.push(`${formatInt(otherDays)} put on hold on other days`);
  return parts.length ? parts.join("; ") : null;
}

/** "since Sep 24" when most of an employer's held cases share one entry day, "since before Aug 27" when most predate the record. */
export function holdSinceShort(r: EmployerStageRow, logFrom: string | null): string | null {
  const held = r.byStatus[HOLD_STATUS] ?? 0;
  const short = (iso: string) => longDate(iso).replace(/, \d{4}$/, "").replace(/^(\w{3})\w*/, "$1");
  if (r.holdSince && (r.holdSinceCases ?? 0) * 2 >= held) return `since ${short(r.holdSince)}`;
  if (logFrom && (r.holdBeforeLog ?? 0) * 2 >= held) return `since before ${short(logFrom)}`;
  return null;
}

const APPEAL_STATUSES = ["RECONSIDERATION APPEALS", "NORD ISSUED", "BALCA APPEALS", "REQUEST FOR REVIEW"] as const;

/**
 * "216 on hold, 3 at RFI, 26 under appeal": the cases outside the queue,
 * each named by who acted. Hold and RFI are DOL's; an appeal is the
 * employer's. Empty when the employer has none of the three.
 */
export function breakdownParts(row: EmployerStageRow): string[] {
  const at = (s: string) => row.byStatus[s] ?? 0;
  const appeals = APPEAL_STATUSES.reduce((a, s) => a + at(s), 0);
  return [
    at(HOLD_STATUS) > 0 ? `${formatInt(at(HOLD_STATUS))} on hold` : "",
    at("RFI ISSUED") > 0 ? `${formatInt(at("RFI ISSUED"))} at RFI` : "",
    appeals > 0 ? `${formatInt(appeals)} under appeal` : "",
  ].filter(Boolean);
}

/** What the census knows, for one employer's answer. */
export interface HoldLookup {
  employers: readonly EmployerStageRow[];
  /** `EmployerStagesDoc.alsoHeld`: null when the doc can't say who else has a case on hold. */
  alsoHeld: readonly EmployerStageRow[] | null;
  logFrom: string | null;
  /** The record's day: a clear answer names it, and the last certification is counted to it. */
  asOf: string;
}

/**
 * "held": how many of its pending cases DOL holds, and since when. "clear": the record shows none on hold, and where its
 * pending cases are when the census lists it. "unlisted": the doc predates `alsoHeld`, so an employer it doesn't list may still have
 * a case on hold, and the line says what the count covers instead.
 */
export interface HoldAnswer {
  kind: "held" | "clear" | "unlisted";
  text: string;
  /** "held": the count ("20 of 20") and the words after it, as the line says them; the picture's big figure. */
  figure?: { value: string; words: string };
  /** "clear": the line without its name and day, for the picture, which prints both apart. */
  detail?: string;
  /** "held": when DOL last certified a case of its, where either record holds one (`lastCertifiedLine`). */
  certified?: string;
}

/**
 * How long a held employer has gone without a certification, counted to the record's own day: "DOL last certified one
 * of its cases on September 9, 2026, 105 days before this record." A day our check saw is worded as one we saw. The
 * figure and nothing about why: an employer with nothing due looks the same.
 */
export function lastCertifiedLine(row: EmployerStageRow, asOf: string): string | null {
  if (!row.lastCertified || row.lastCertified > asOf) return null;
  const n = daysBetween(row.lastCertified, asOf);
  const ago = n === 0 ? "the day of this record" : `${formatDays(n)} before this record`;
  return row.lastCertifiedSeen
    ? `We last saw one of its cases certified on ${longDate(row.lastCertified)}, ${ago}.`
    : `DOL last certified one of its cases on ${longDate(row.lastCertified)}, ${ago}.`;
}

const spelling = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** The row for a picked employer: by its slug, or by its spelling for a row the census keys by name alone. */
function rowFor(rows: readonly EmployerStageRow[], pick: { slug: string | null; name: string }): EmployerStageRow | null {
  if (pick.slug) {
    const bySlug = rows.find((r) => r.slug === pick.slug);
    if (bySlug) return bySlug;
  }
  const name = spelling(pick.name);
  return rows.find((r) => r.slug === null && spelling(r.name) === name) ?? null;
}

const pendingCases = (n: number) => `${formatInt(n)} pending PERM case${n === 1 ? "" : "s"}`;

/**
 * One employer's answer to "is its PERM on hold?", in one line that starts with the name as it was picked:
 * "The Kroger Co.: 20 of 20 pending PERM cases on hold since December 10, 2026." The day comes from
 * `holdSincePhrase`, so the line dates a hold exactly as the rest of the page does. No reason, ever: DOL gives none.
 */
export function holdAnswer(pick: { slug: string | null; name: string }, lookup: HoldLookup): HoldAnswer {
  const name = pick.name;
  const row = rowFor(lookup.employers, pick) || (lookup.alsoHeld ? rowFor(lookup.alsoHeld, pick) : null);
  // What the record of that day shows, never "not on hold": a hold DOL hasn't entered yet isn't in it.
  const clear = (where = ""): HoldAnswer => {
    const shown = (day: string) => `DOL's record${day} doesn't show its PERM filings on hold.${where && ` ${where}`}`;
    return { kind: "clear", text: `${name}: ${shown(` of ${longDate(lookup.asOf)}`)}`, detail: shown("") };
  };
  if (!row) {
    return lookup.alsoHeld
      ? clear()
      : {
          kind: "unlisted",
          text: `${name} isn't among the ${formatInt(lookup.employers.length)} employers this count lists, the ones with the most PERM cases outside DOL's normal queue.`,
        };
  }
  const held = row.byStatus[HOLD_STATUS] ?? 0;
  if (held > 0) {
    const value = `${formatInt(held)} of ${formatInt(row.pending)}`;
    const cases = `pending PERM case${row.pending === 1 ? "" : "s"}`;
    const since = holdSincePhrase(row, lookup.logFrom);
    const words = since && since.startsWith("on hold since") ? `${cases} ${since}` : `${cases} on hold${since ? ` (${since})` : ""}`;
    const certified = lastCertifiedLine(row, lookup.asOf);
    return { kind: "held", text: `${name}: ${value} ${words}.`, figure: { value, words }, ...(certified ? { certified } : {}) };
  }
  const queue = row.byStatus[QUEUE_STATUS] ?? 0;
  if (queue === row.pending) {
    return clear(`Its ${pendingCases(row.pending)} ${row.pending === 1 ? "is" : "are"} in DOL's normal queue.`);
  }
  const parts = breakdownParts(row);
  const named = (row.byStatus["RFI ISSUED"] ?? 0) + APPEAL_STATUSES.reduce((a, s) => a + (row.byStatus[s] ?? 0), 0);
  const other = row.review - named;
  if (other > 0) parts.push(`${formatInt(other)} at another stage`);
  const inQueue = `${queue === 0 ? "None" : formatInt(queue)} of its ${pendingCases(row.pending)} ${queue === 1 ? "is" : "are"} in DOL's normal queue`;
  return clear(`${inQueue}; ${parts.join(", ")}.`);
}

/** Said beside every hold answer, on the page and its picture: DOL gives none, so neither does the site. */
export const HOLD_NO_REASON = "DOL gives no reason with a hold.";

/**
 * Whether one employer's cases are among those moving slowest (behind_month in ingest_case_status_direct.py): its
 * line, or null. The doc lists the slowest alone, so an employer it leaves out gets no line, never "on pace".
 */
export function behindLine(slug: string | null, behind: BehindMonths | null): string | null {
  const row = slug ? behind?.employers.find((r) => r.slug === slug) : undefined;
  if (!row || !behind) return null;
  const usual = row.expected < 1 ? "fewer than 1" : `about ${formatInt(Math.round(row.expected))}`;
  return `Its cases are also moving slower than others filed when they were: ${formatInt(row.waiting)} of the ${formatInt(row.filed)} it filed in the year before ${monthYear(behind.front) ?? behind.front}, the month DOL is deciding, are still in analyst review, where ${usual} would be at the usual pace. DOL doesn't say why.`;
}

/**
 * What the check can't see: DOL prints an on-hold status for PERM cases alone. The other programs' records can't stand in
 * for one (Dec 25 2026). None of their statuses says an employer is stopped. Two of the seven barred H-2A employers with
 * filings to compare had applications certified during the bar. An employer gone quiet with overdue cases was decided
 * again within 30 days in 84 to 100 flags of 100. DOL's debarment lists, the lines below this one, are the sign there is.
 */
export const HOLD_PERM_ONLY = "This covers PERM only: DOL's records for wage requests, LCAs, H-2A, H-2B and CW-1 have no status that says an employer is stopped.";

/** The day an answer stands on, in the words the check, its line and its picture all print. */
export function holdRecordLine(asOf: string): string {
  return `DOL's case record, as of ${longDate(asOf)}.`;
}

/** An answer as one line for a group chat: the answer, its day (a clear answer already names it) and the employer's page (`entityHref`) typed out. */
export function holdShareLine(answer: HoldAnswer, asOf: string, href: string): string {
  return `${answer.text} ${answer.kind === "clear" ? "" : `${holdRecordLine(asOf)} `}permtracker.app${href}`;
}

const STATUS_WORDS: Record<string, string> = {
  "ANALYST REVIEW": "back to analyst review",
  CERTIFIED: "certified",
  DENIED: "denied",
  WITHDRAWN: "withdrawn",
  "RFI ISSUED": "sent a request for information",
};

/** "215 cases put on hold" / "201 taken off hold, back to analyst review". */
export function moveSentence(m: HoldMove): string {
  const cases = `${formatInt(m.n)} case${m.n === 1 ? "" : "s"}`;
  if (m.dir === "on") return `${cases} put on hold`;
  const where = STATUS_WORDS[m.to] ?? m.to.toLowerCase();
  return `${cases} taken off hold, ${where}`;
}

/**
 * "DOL certified 44 of its cases" / "12 of its cases were withdrawn by the
 * employer". Names who acted: DOL decides, the employer withdraws.
 */
export function decisionSentence(m: Pick<DecisionMove, "to" | "n">): string {
  const cases = `${formatInt(m.n)} of its cases`;
  if (m.to === "WITHDRAWN") return `${cases} ${m.n === 1 ? "was" : "were"} withdrawn by the employer`;
  return `DOL ${m.to === "CERTIFIED" ? "certified" : "denied"} ${cases}`;
}

/** "DOL put 215 of its cases on hold" / "DOL took 201 of its cases off hold, back to analyst review". */
export function holdSentence(m: Pick<HoldMove, "dir" | "to" | "n">): string {
  const cases = `${formatInt(m.n)} of its cases`;
  if (m.dir === "on") return `DOL put ${cases} on hold`;
  const them = m.n === 1 ? "it" : "them";
  switch (m.to) {
    case "ANALYST REVIEW":
      return `DOL took ${cases} off hold, back to analyst review`;
    case "CERTIFIED":
      return `DOL took ${cases} off hold and certified ${them}`;
    case "DENIED":
      return `DOL took ${cases} off hold and denied ${them}`;
    case "RFI ISSUED":
      return `DOL took ${cases} off hold and sent a request for information`;
    case "WITHDRAWN":
      return `${cases} came off hold as withdrawals by the employer`;
    default:
      return `DOL moved ${cases} off hold, to ${m.to.toLowerCase()}`;
  }
}

/**
 * Every employer-wide move in one list, newest first, keyed for the follow
 * alerts' change detector: `<date>|hold-on|<to>`, `<date>|hold-off|<to>`,
 * `<date>|decided|<to>`. One key per group, so a follower hears of each once.
 */
export interface EmployerMove {
  key: string;
  /** The day the sweep recorded it: for the key, windows and order. Show `worked`. */
  date: string;
  /** The day or days DOL worked on it, oldest first: the date a reader is shown. */
  worked: string[];
  slug: string | null;
  name: string;
  sentence: string;
  tone: "good" | "bad" | "neutral";
  n: number;
}

export function employerMoves(doc: Pick<EmployerStagesDoc, "holdMoves" | "decisionMoves">): EmployerMove[] {
  const out: EmployerMove[] = [
    ...doc.holdMoves.map((m) => ({
      key: `${m.date}|hold-${m.dir}|${m.to}`,
      date: m.date,
      worked: workedOn(m),
      slug: m.slug,
      name: m.name,
      sentence: holdSentence(m),
      tone: (m.dir === "on" ? "bad" : m.to === "CERTIFIED" ? "good" : "neutral") as EmployerMove["tone"],
      n: m.n,
    })),
    ...doc.decisionMoves.map((m) => ({
      key: `${m.date}|decided|${m.to}`,
      date: m.date,
      worked: workedOn(m),
      slug: m.slug,
      name: m.name,
      sentence: decisionSentence(m),
      tone: (m.to === "CERTIFIED" ? "good" : m.to === "DENIED" ? "bad" : "neutral") as EmployerMove["tone"],
      n: m.n,
    })),
  ];
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.n - a.n);
}

/** Most cases outside the normal queue, then most pending, then name. */
export function rankByReview(rows: readonly EmployerStageRow[], take = 50): EmployerStageRow[] {
  return [...rows]
    .filter((r) => r.review > 0)
    .sort((a, b) => b.review - a.review || b.pending - a.pending || a.name.localeCompare(b.name))
    .slice(0, take);
}

/** Highest share of pending outside the normal queue, above the floor, then count. */
export function rankByShare(rows: readonly EmployerStageRow[], take = 50, floor = SHARE_FLOOR): EmployerStageRow[] {
  return [...rows]
    .filter((r) => r.pending >= floor && r.review > 0)
    .sort((a, b) => b.share - a.share || b.review - a.review || a.name.localeCompare(b.name))
    .slice(0, take);
}

/** The share of the nationwide cases at a status that one employer holds, 0 when the status is empty. */
export function nationalShare(row: EmployerStageRow, status: string, nationwide: Record<string, number>): number {
  const total = nationwide[status] ?? 0;
  const mine = row.byStatus[status] ?? 0;
  return total > 0 ? mine / total : 0;
}

/** One day's employer-wide hold moves, biggest first. */
export interface HoldDay {
  date: string;
  moves: HoldMove[];
}

/** Hold moves grouped by the day DOL worked on them (the later day, for a move seen across two), newest first. */
export function movesByDay(moves: readonly HoldMove[]): HoldDay[] {
  const byDate = new Map<string, HoldMove[]>();
  for (const m of moves) {
    const worked = workedOn(m);
    const day = worked[worked.length - 1] ?? m.date;
    byDate.set(day, [...(byDate.get(day) ?? []), m]);
  }
  return [...byDate]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
    .map(([date, ms]) => ({ date, moves: [...ms].sort((a, b) => b.n - a.n) }));
}

const listWords = (xs: string[]) =>
  xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/**
 * A day's moves as one or two plain sentences: the holds first, then the
 * releases, each naming DOL as the one acting, with no reason (DOL gives none).
 */
export function dayHoldSentence(day: HoldDay): string {
  const on = day.moves.filter((m) => m.dir === "on");
  const off = day.moves.filter((m) => m.dir === "off");
  const out: string[] = [];
  if (on.length === 1) {
    out.push(`DOL put ${formatInt(on[0]!.n)} PERM cases at ${on[0]!.name} on hold.`);
  } else if (on.length > 1) {
    out.push(`DOL put PERM cases on hold at ${listWords(on.map((m) => `${m.name} (${formatInt(m.n)})`))}.`);
  }
  off.forEach((m, i) => {
    const lead = i === 0 && on.length === 0 ? "DOL took" : "It took";
    const where = STATUS_WORDS[m.to] ?? m.to.toLowerCase();
    out.push(`${lead} ${formatInt(m.n)} cases at ${m.name} off hold, ${where}.`);
  });
  return out.join(" ");
}

/** Employers with at least `min` cases on hold, most first. */
export function heldRanking(rows: readonly EmployerStageRow[], min = 5, take = 10): EmployerStageRow[] {
  return rows
    .filter((r) => (r.byStatus[HOLD_STATUS] ?? 0) >= min)
    .sort((a, b) => (b.byStatus[HOLD_STATUS] ?? 0) - (a.byStatus[HOLD_STATUS] ?? 0))
    .slice(0, take);
}
