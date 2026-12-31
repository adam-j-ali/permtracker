/**
 * The cases people reported themselves, from every source this site reads, merged so each person is one case
 * (scripts/build_reported_cases.py and scripts/lib_reported_cases.py, table `reported_cases`), and the figures drawn
 * from them.
 *
 * A case names every source that holds it: a community sheet, Reddit, Telegram, WhatsApp, Facebook (posts typed in by
 * hand), VisaStats' tracker, or a timeline shared on this site. Two records become one case only when they agree on three dates and contradict on nothing; a
 * case that only might repeat another says so (`maybeRepeats`), and one that adds nothing to its repeat never reaches
 * a page. Usernames, names and receipt numbers never reach this site. Everything but a reviewed timeline is unchecked,
 * so a page says where each case came from.
 */
import { andWords } from "@convex/lib/format";
import { spreadOf } from "@convex/lib/spread";
import { sheetFor, SHEETS } from "./communitySheets";

import { daysBetween } from "@/lib/time";
import { textOrNull } from "@convex/lib/readValues";

/** The places reported cases come from, said once (./reportedPlaces.ts): "cases people reported in ${REPORTED_PLACES}". */
export { REPORTED_COMMUNITY_PLACES, REPORTED_PLACES } from "./reportedPlaces";

export interface ReportedCase {
  id: string;
  /** The sources that hold the case, a community sheet first. */
  sources: string[];
  category: string | null;
  chargeability: string | null;
  priorityDate: string | null;
  /** A priority date given in words ("Current"). */
  priorityNote: string | null;
  receiptDate: string | null;
  biometricsDate: string | null;
  transferDate: string | null;
  /** The day USCIS scheduled the interview or sent its notice; kept from Dec 22 2026 on. */
  noticeDate: string | null;
  approvalDate: string | null;
  cardDate: string | null;
  /** Whether a visa number was available, as the source says; null when it doesn't. */
  visaAvailable: boolean | null;
  /** The status held while waiting (H-1B, F-1 STEM OPT). */
  status: string | null;
  asOf: string | null;
  /** How many cases from other sources this one might be: two dates agree, too few to call them one person. */
  maybeRepeats: number;
}

const NAMES: Record<string, string> = {
  reddit: "Reddit",
  telegram: "Telegram",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
  discord: "Discord",
  // A group's shared sheet, saved when the group shares it: named as the group's sheet, never by the group's name.
  "tampa-whatsapp-sheet": "a Tampa WhatsApp group's shared sheet",
  visastats: "VisaStats",
  timeline: "a timeline shared here",
  "consular-report": "a consulate report shared here",
};

const isSheet = (key: string) => SHEETS.some((s) => s.key === key);

/**
 * Any other WhatsApp group's shared sheet, found and loaded by the WhatsApp reader: its key is this prefix and a salted
 * code (scripts/ingest_community_posts.py SHEET_PREFIX), so it's named as a group's sheet, never by the code.
 */
const SHARED_SHEET = "whatsapp-sheet-";
const sharedSheet = (key: string) => key.startsWith(SHARED_SHEET);

export function sourceName(key: string): string {
  const sheet = sheetFor(key);
  if (sheet) return `the ${sheet.name} sheet`;
  return NAMES[key] ?? (sharedSheet(key) ? "a WhatsApp group's shared sheet" : key);
}

// The two forms on this site each name themselves, so a table never shows two rows called "Shared here".
const SHORT: Record<string, string> = {
  timeline: "Timelines shared here",
  "consular-report": "Consulate reports shared here",
  "tampa-whatsapp-sheet": "Tampa WhatsApp group's sheet",
};

/** A table cell's name for a source: the sheet's own name, or the place ("Reddit"). */
export function shortSourceName(key: string): string {
  return sheetFor(key)?.name ?? SHORT[key] ?? NAMES[key] ?? (sharedSheet(key) ? "WhatsApp group's sheet" : key);
}

/**
 * The kind of place a case was reported in, for the counts over every case: what a reader can use. Which group or sheet
 * it was is said only beside that place's own rows.
 */
export type ReportKind = "chat" | "forum" | "sheet" | "site";
export const REPORT_KINDS: Record<ReportKind, string> = {
  chat: "Group chats",
  forum: "Online forums",
  sheet: "Shared spreadsheets and trackers",
  site: "PERM Tracker",
};
const KIND: Record<string, ReportKind> = {
  telegram: "chat",
  whatsapp: "chat",
  discord: "chat",
  reddit: "forum",
  facebook: "forum",
  timeline: "site",
  "consular-report": "site",
};
export const reportKind = (key: string): ReportKind => KIND[key] ?? "sheet";

/** Cases by the kind of place, the most first: a case in two chats counts once under chats. */
export function casesByKind(groups: readonly { sources: readonly string[]; cases: number }[]): { kind: ReportKind; cases: number }[] {
  const total = new Map<ReportKind, number>();
  for (const g of groups) for (const kind of new Set(g.sources.map(reportKind))) total.set(kind, (total.get(kind) ?? 0) + g.cases);
  return [...total].map(([kind, cases]) => ({ kind, cases })).sort((a, b) => b.cases - a.cases);
}

/** "the San Fernando Filers sheet, Reddit and Telegram". */
export function reportedIn(sources: readonly string[]): string {
  return andWords(sources.map(sourceName));
}

/** Every source the cases came from, each once, the sheets first and then in the order they appear. */
export function sourcesIn(rows: readonly { sources: string[] }[]): string[] {
  const seen = new Set<string>();
  for (const r of rows) for (const s of r.sources) seen.add(s);
  return [...seen].sort((a, b) => Number(isSheet(b)) - Number(isSheet(a)));
}

type Row = Record<string, string | number | null>;
/** A stored JSON list of words; an unreadable one is empty. */
export const list = (v: unknown): string[] => {
  try {
    const parsed: unknown = JSON.parse(String(v ?? "[]"));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
};

/** A `reported_cases` row as a case. libSQL hands integers back as strings, so "0" is read as false here. */
export function fromRow(r: Row): ReportedCase {
  const sources = list(r.source_names).sort((a, b) => Number(isSheet(b)) - Number(isSheet(a)));
  const avail = textOrNull(r.visa_available);
  return {
    id: String(r.case_id),
    sources,
    category: textOrNull(r.category),
    // Some sources write "None" where the person gave no country.
    chargeability: textOrNull(r.chargeability) === "None" ? null : textOrNull(r.chargeability),
    priorityDate: textOrNull(r.priority_date),
    priorityNote: textOrNull(r.priority_note),
    receiptDate: textOrNull(r.i485_receipt),
    biometricsDate: textOrNull(r.biometrics),
    transferDate: textOrNull(r.transfer),
    noticeDate: textOrNull(r.interview_scheduled),
    approvalDate: r.i485_decision === "approved" ? textOrNull(r.i485_decided) : null,
    cardDate: textOrNull(r.card),
    visaAvailable: avail === null ? null : Number(avail) === 1,
    status: textOrNull(r.nonimmigrant_status),
    asOf: textOrNull(r.as_of),
    // A link to a row of a source this case already holds is a spouse or a batch-mate, never a repeat to flag.
    maybeRepeats: list(r.possible_dupes).filter((id) => !sources.includes(id.split(":")[0]!)).length,
  };
}

/** A case reported at a consulate, as its page lists it. The case's own id stays on the server, so it isn't here. */
export interface PostReportedCase {
  sources: string[];
  /** The category's name ("EB-2", "Family F2A"), or null when the report didn't say. */
  category: string | null;
  priorityDate: string | null;
  nvcComplete: string | null;
  scheduledDate: string | null;
  interviewDate: string | null;
  visaDate: string | null;
  outcome: string | null;
  maybeRepeats: number;
}

/** A consulate row as a case; `categories` names each category code (scripts/data/reported_steps.json). */
export function fromPostRow(r: Row, categories: Readonly<Record<string, string>>): PostReportedCase {
  const base = fromRow(r);
  const code = textOrNull(r.category_code);
  return {
    sources: base.sources,
    category: code && code !== "unsaid" ? (categories[code] ?? null) : null,
    priorityDate: base.priorityDate,
    nvcComplete: textOrNull(r.nvc_complete),
    scheduledDate: textOrNull(r.consular_scheduled),
    interviewDate: textOrNull(r.consular_interview),
    visaDate: textOrNull(r.visa_issued),
    outcome: textOrNull(r.consular_outcome),
    maybeRepeats: base.maybeRepeats,
  };
}

export interface TransferCohort {
  transferDate: string;
  cases: number;
  approved: number;
  /** The median days from the move to the approval, from MEDIAN_FROM approvals that came after the move. */
  medianDays: number | null;
  /** The same days' average and nine in ten (convex/lib/spread.ts). */
  mean?: number;
  p90?: number;
  /** Still waiting with a visa number available: the ones people worry about. */
  waitingAvailable: number;
}

/** A median from fewer approvals than this reads as one person's case, so none is given. */
export const MEDIAN_FROM = 3;

const days = daysBetween;

function median(xs: number[]): number | null {
  if (xs.length < MEDIAN_FROM) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

/** Every transfer day the cases name, newest first. A case without a transfer day isn't in any. */
export function transferCohorts(rows: readonly ReportedCase[]): TransferCohort[] {
  const by = new Map<string, ReportedCase[]>();
  for (const r of rows) {
    if (!r.transferDate) continue;
    const group = by.get(r.transferDate) ?? [];
    group.push(r);
    by.set(r.transferDate, group);
  }
  return [...by.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([transferDate, group]) => {
      const approved = group.filter((r) => r.approvalDate);
      const after = approved.filter((r) => r.approvalDate! >= transferDate).map((r) => days(transferDate, r.approvalDate!));
      return {
        transferDate,
        cases: group.length,
        approved: approved.length,
        medianDays: median(after),
        ...spreadOf(after),
        waitingAvailable: group.filter((r) => !r.approvalDate && r.visaAvailable === true).length,
      };
    });
}
