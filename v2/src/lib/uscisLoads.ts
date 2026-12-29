/**
 * The three quarterly files a page draws beside the form workbook, packed for the browser: one entry a quarter, keyed
 * by the month it ends in (`YYYY-MM`), so the site's month control picks quarters.
 */
import { monthYear } from "@convex/lib/months";

import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { postedWords, type PostedReading } from "@/lib/postedOffices";
import type { PostedLine } from "@/lib/postedHistory";
import { changeWords, yearChange } from "@/lib/uscisPosted";
import { monthsPhrase, quarterLabel } from "@/lib/uscisQuarterlyShape";
import type { NetBacklogRow, OptQuarterRow, PendingDaysRow, PremiumRequestRow } from "@/lib/db/uscisQuarterly";

export interface QuarterKey {
  month: string;
  end: string;
  fy: number;
  quarter: number;
}

/** Rows grouped into quarters, in the order read (oldest first). */
function quartersOf<T extends { fy: number; quarter: number }>(rows: readonly T[], endOf: (r: T) => string): (QuarterKey & { rows: T[] })[] {
  const out: (QuarterKey & { rows: T[] })[] = [];
  for (const r of rows) {
    let q = out.at(-1);
    if (!q || q.fy !== r.fy || q.quarter !== r.quarter) {
      q = { month: endOf(r).slice(0, 7), end: endOf(r), fy: r.fy, quarter: r.quarter, rows: [] };
      out.push(q);
    }
    q.rows.push(r);
  }
  return out;
}

export interface BacklogQuarter extends QuarterKey {
  total: number | null;
  frontlog: number | null;
  /** One entry per name in `names`, in order. */
  forms: (number | null)[];
}

export interface BacklogSeries {
  /** [form, title] of every line any quarter held. */
  names: [string, string][];
  quarters: BacklogQuarter[];
}

export function packBacklog(rows: readonly NetBacklogRow[]): BacklogSeries {
  const names: [string, string][] = [];
  const at = new Map<string, number>();
  for (const r of rows) {
    if (r.measure !== "net_backlog" || r.form === "TOTAL") continue;
    const key = `${r.form}|${r.title}`;
    if (!at.has(key)) at.set(key, names.push([r.form, r.title]) - 1);
  }
  const quarters = quartersOf(rows, (r) => r.asOf).map(({ rows: list, ...key }): BacklogQuarter => {
    const forms: (number | null)[] = names.map(() => null);
    let total: number | null = null;
    let frontlog: number | null = null;
    for (const r of list) {
      if (r.measure === "frontlog") frontlog = r.value;
      else if (r.form === "TOTAL") total = r.value;
      else forms[at.get(`${r.form}|${r.title}`)!] = r.value;
    }
    return { ...key, total, frontlog, forms };
  });
  return { names, quarters };
}

export interface PremiumQuarter extends QuarterKey {
  concurrent: number;
  upgrade: number;
  total: number;
  /** [form, total], USCIS's total left out. */
  forms: [string, number][];
}

export function packPremium(rows: readonly PremiumRequestRow[]): PremiumQuarter[] {
  return quartersOf(rows, (r) => r.quarterEnd).flatMap(({ rows: list, ...key }) => {
    const all = list.find((r) => r.form === "ALL");
    if (!all) return [];
    return [{ ...key, concurrent: all.concurrent, upgrade: all.upgrade, total: all.total, forms: list.filter((r) => r.form !== "ALL").map((r): [string, number] => [r.form, r.total]) }];
  });
}

export const PENDING_SERIES = [
  { key: "initial-all", filing: "initial", scope: "all", label: "First cards, every category" },
  { key: "initial-c8", filing: "initial", scope: "c8", label: "First cards, pending asylum (c)(8)" },
  { key: "renewal-all", filing: "renewal", scope: "all", label: "Renewals, every category" },
  { key: "renewal-c8", filing: "renewal", scope: "c8", label: "Renewals, pending asylum (c)(8)" },
] as const;

/** Where a wait counts as long: every file, old ranges and new, ends one of its ranges before this day. */
export const LONG_WAIT_DAYS = 180;

export interface PendingQuarter extends QuarterKey {
  /** By PENDING_SERIES key: the ranges as printed, [label, days_min, count]. */
  series: Record<string, [string, number, number][]>;
}

export function packPendingDays(rows: readonly PendingDaysRow[]): PendingQuarter[] {
  return quartersOf(rows, (r) => r.asOf).map(({ rows: list, ...key }) => ({
    ...key,
    series: Object.fromEntries(
      PENDING_SERIES.map((s) => [s.key, list.filter((r) => r.filing === s.filing && r.scope === s.scope).map((r): [string, number, number] => [r.bucket, r.daysMin, r.count])]),
    ),
  }));
}

/** Waiting in all, and waiting LONG_WAIT_DAYS or longer. */
export function pendingTotals(ranges: readonly [string, number, number][]): { all: number; long: number } {
  return {
    all: ranges.reduce((a, [, , n]) => a + n, 0),
    long: ranges.reduce((a, [, min, n]) => a + (min >= LONG_WAIT_DAYS ? n : 0), 0),
  };
}

/** The categories most I-765s are filed under, as readers call them, by USCIS's file codes. A code with no name here shows USCIS's words. */
const I765_NAMES: Readonly<Record<string, string>> = {
  A02: "Temporary resident under the 1986 legalization law",
  A03: "Refugee",
  A04: "Paroled as a refugee",
  A05: "Granted asylum",
  A06: "K-1 fiancé(e) or K-2 child",
  A07: "Parent or child of a NATO or international organization immigrant (N-8 or N-9)",
  A08: "Citizen of a Pacific island state",
  A09: "K-3 or K-4 spouse or child",
  A10: "Withholding of removal",
  A11: "Deferred enforced departure",
  A12: "Temporary protected status (TPS)",
  A13: "Family unity voluntary departure",
  A14: "LIFE Act spouse or child of a green card holder",
  A15: "V visa spouse or child of a green card holder",
  A16: "T visa holder",
  A17: "Spouse of an E-1 or E-2 worker",
  A18: "Spouse of an L-1 worker",
  A19: "U visa holder",
  A20: "Family of a U visa holder",
  C01: "Family of a foreign government official (A-1 or A-2)",
  C02: "E-1 family of Taiwan's representative office",
  C031: "Student practical training",
  C032: "Student with an international organization",
  C033: "Student with severe economic hardship",
  C03A: "OPT before graduating",
  C03B: "OPT after graduating",
  C03C: "STEM OPT extension",
  C04: "Family of an international organization's staff",
  C05: "Spouse or child of an exchange visitor (J-2)",
  C06: "M-1 student practical training",
  C07: "Family of a NATO member",
  C08: "While an asylum case is pending",
  C09: "With an I-485 (green card application) pending",
  C09P: "With an I-485 pending, with advance parole",
  C10: "While cancellation of removal or NACARA is pending",
  C11: "Parole",
  C12: "Voluntary departure granted",
  C14: "Deferred action",
  C16: "Registry application pending",
  C16P: "Registry application pending, with advance parole",
  C171: "Household employee of a visitor or worker",
  C172: "Household employee of a US citizen",
  C173: "Employee of a foreign airline",
  C18: "Order of removal, under supervision",
  C19: "While a TPS application is pending",
  C20: "Legalization application under section 210",
  C21: "Witness or informant (S visa)",
  C22: "Legalization application under section 245A",
  C24: "LIFE Act legalization applicant",
  C25: "Family of a T visa holder",
  C26: "H-4 spouse of an H-1B worker",
  C27: "Abused spouse of a nonimmigrant",
  C28: "Abused spouse of an E visa holder",
  C29: "Abused spouse of a G visa holder",
  C30: "Abused spouse of an H visa holder",
  C31: "Approved VAWA petition",
  C33: "DACA",
  C35: "Employment green card approved, visa not yet available",
  C36: "Family of an approved employment green card petition",
  C37: "Northern Mariana Islands long-term resident applicant",
  C40: "While a T visa application is pending",
  NONE: "No category given",
};

/** "(c)(9)", the category as USCIS's forms write it, from its file code ("C09"); null for a code that isn't one. */
export function i765CategoryCode(code: string): string | null {
  const [, letter, number, sub] = /^([AC])(\d{2})([ABC])?$/.exec(code) ?? [];
  if (!letter || !number) return null;
  return `(${letter.toLowerCase()})(${Number(number)})${sub ? `(${sub})` : ""}`;
}

export const i765CategoryName = (code: string, description: string): string => I765_NAMES[code] ?? description;

const U_T_VAWA = "/guides/how-many-u-t-and-vawa-petitions-are-approved";
const OPT = "/opt-tracker";

/** The category's own road or guide on this site, where there is one. */
export const I765_LINKS: Readonly<Partial<Record<string, string>>> = {
  A03: "/refugee-admissions",
  A04: "/refugee-admissions",
  A12: "/tps",
  A16: U_T_VAWA,
  A19: U_T_VAWA,
  A20: U_T_VAWA,
  C03A: OPT,
  C03B: OPT,
  C03C: OPT,
  C08: "/tools/asylum-clock",
  C09: "/guides/ead-and-advance-parole-timelines",
  C11: "/humanitarian-parole",
  C19: "/tps",
  C25: U_T_VAWA,
  C26: "/h-4-visa",
  C31: U_T_VAWA,
  C33: "/daca",
  C35: "/visa-bulletin",
  C36: "/visa-bulletin",
  C40: U_T_VAWA,
};

/** The (c)(3) categories an OPT student files under, as USCIS's I-765 file codes them, the most used first. */
export const OPT_KINDS = [
  { code: "C03B", label: "OPT after graduating" },
  { code: "C03C", label: "STEM OPT extension" },
  { code: "C03A", label: "OPT before graduating" },
] as const;

export interface OptCounts {
  received: number | null;
  approved: number | null;
  denied: number | null;
  pending: number | null;
}

export interface OptQuarter extends QuarterKey {
  kinds: Partial<Record<string, OptCounts>>;
}

export function packOpt(rows: readonly OptQuarterRow[]): OptQuarter[] {
  return quartersOf(rows, (r) => r.quarterEnd).map(({ rows: list, ...key }) => ({
    ...key,
    kinds: Object.fromEntries(list.map(({ code, received, approved, denied, pending }) => [code, { received, approved, denied, pending }])),
  }));
}

/** USCIS's code for the (c)(3) row of the I-765 on its processing-times page. */
export const OPT_SUBTYPE = "147-C3";

/**
 * USCIS's posted time for (c)(3) as one line: the Potomac center posted it until September 2025 and Service Center
 * Operations since, never both on one day, so the two read as one history. Null under two postings.
 */
export function optPostedLine(readings: readonly PostedReading[]): PostedLine | null {
  const held = readings.filter((r) => r.months !== null).sort((a, b) => a.published.localeCompare(b.published));
  const byDay = [...new Map(held.map((r) => [r.published, r])).values()];
  const last = byDay.at(-1);
  if (!last || byDay.length < 2) return null;
  const points = byDay.map((r): [string, number] => [r.published, r.months!]);
  const since = monthYear(points[0]![0].slice(0, 7)) ?? points[0]![0];
  const year = yearChange(points);
  const figure = last.postedText ? postedWords(last.postedText, last.months!) : monthsPhrase(last.months!);
  return {
    form: "I-765",
    subtype: OPT_SUBTYPE,
    office: last.office,
    label: `USCIS's posted time for OPT and STEM OPT work permits, category (c)(3), every posting since ${since}`,
    name: "OPT and STEM OPT",
    now: `USCIS posts ${figure} as of its ${formatAsOf(last.published) ?? last.published} posting${year ? `, ${changeWords(year)}` : ""}.`,
    points,
  };
}

/** The newest quarter in one sentence: how many of the two main kinds were waiting when it ended. */
export function optLede(q: OptQuarter): string {
  const [after, stem] = [q.kinds.C03B?.pending ?? null, q.kinds.C03C?.pending ?? null];
  const when = quarterLabel(q.fy, q.quarter);
  const parts = [after === null ? null : `${formatInt(after)} for OPT after graduating`, stem === null ? null : `${formatInt(stem)} for a STEM OPT extension`].filter(Boolean);
  return parts.length > 0 ? `Waiting at the end of ${when}: ${parts.join(" and ")}.` : `USCIS's counts by quarter, to ${when}.`;
}
