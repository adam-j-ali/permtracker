import "server-only";

import { cache } from "react";

import { byPeriod, isEarly, WITHHELD_REASON, type FigureFamily, type FigureSpan, type UscisFigure, type WithheldMark } from "@/lib/uscisFigures";

import { rows } from "./client";
import { beforeFirstLoad } from "./firstLoad";

/**
 * USCIS's quarterly DACA, TPS, U, T, VAWA, juvenile (SIJ), waiver and EB-5 reports, as `scripts/ingest_uscis_quarterly.py` stores
 * them: one figure a row in `uscis_quarterly_figures`, every report's own printing kept.
 *
 * USCIS restates earlier periods, so each period is read whole from the newest report that printed it.
 * `uscis_figure_periods` names that report, one row a period, which makes the read a key lookup in both tables: it
 * touches the rows it returns. Never sum or join `uscis_quarterly_figures` without it, or a period counts once for
 * every report that printed it.
 *
 * A withheld count comes back with its reason and no value, and petitions received that were printed once come back
 * `early` (`src/lib/uscisFigures.ts` says why; draw a trend from its `trendOf`, with those points hatched).
 *
 * Each reader answers null before the first load and throws when the database can't be read.
 */

const COLUMNS = "f.breakdown, f.item, f.item2, f.span, f.period, f.measure, f.value, f.withheld, f.fy, f.quarter, f.quarter_end, f.source_file";
// CROSS JOIN keeps SQLite on this order: the periods first, then each one's figures by key.
const NEWEST_PRINTING =
  "FROM uscis_figure_periods p CROSS JOIN uscis_quarterly_figures f ON f.family = p.family AND f.fy = p.fy" +
  " AND f.quarter = p.quarter AND f.breakdown = p.breakdown AND f.period = p.period";

function figure(family: FigureFamily, r: Record<string, unknown>): UscisFigure {
  const [fy, quarter, period, measure, span] = [Number(r.fy), Number(r.quarter), String(r.period), String(r.measure), String(r.span)];
  const base = {
    breakdown: String(r.breakdown),
    item: String(r.item),
    item2: String(r.item2 ?? ""),
    span: span as FigureSpan,
    period,
    measure,
    early: isEarly(family, { measure, span, period, fy, quarter }),
    report: { fy, quarter, quarterEnd: String(r.quarter_end), file: String(r.source_file) },
  };
  if (!r.withheld && r.value !== null && r.value !== undefined) return { ...base, kind: "counted", value: Number(r.value) };
  const mark = String(r.withheld) as WithheldMark;
  // The table can't hold a missing count with no mark, so this is a mark the loader learned and this didn't.
  if (!(mark in WITHHELD_REASON)) throw new Error(`uscis_quarterly_figures: ${family} ${measure} ${period} is withheld as "${mark}"`);
  return { ...base, kind: "withheld", mark, reason: WITHHELD_REASON[mark] };
}

/** One table of one family: every period it has, or only the newest (a day's snapshot, a total since the start). */
async function readFigures(family: FigureFamily, breakdown: string, only?: "newest"): Promise<UscisFigure[]> {
  const list = await rows<Record<string, unknown>>(
    `SELECT ${COLUMNS} ${NEWEST_PRINTING} WHERE p.family = ? AND p.breakdown = ?` +
      (only ? " AND p.period = (SELECT MAX(period) FROM uscis_figure_periods WHERE family = ? AND breakdown = ?)" : ""),
    only ? [family, breakdown, family, breakdown] : [family, breakdown],
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map((r) => figure(family, r)).sort(byPeriod);
}

/** One item's figures in every period, such as the totals behind a trend: a row or two a period. */
async function readItem(family: FigureFamily, breakdown: string, item: string): Promise<UscisFigure[]> {
  const list = await rows<Record<string, unknown>>(
    `SELECT ${COLUMNS} ${NEWEST_PRINTING} WHERE p.family = ? AND p.breakdown = ? AND f.item = ?`,
    [family, breakdown, item],
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map((r) => figure(family, r)).sort(byPeriod);
}

const newestReport = (figures: readonly UscisFigure[]): UscisFigure["report"] | null =>
  figures.reduce<UscisFigure["report"] | null>((best, f) => (!best || f.report.quarterEnd > best.quarterEnd ? f.report : best), null);

/** The tables of the active DACA report. `metro_area` is missing for two 2024 quarters whose table USCIS got wrong. */
export type DacaActiveTable = "expiration_month" | "country" | "state" | "metro_area" | "sex" | "age" | "age_summary" | "marital_status";

export interface DacaActive {
  /** The day the counts are for. */
  asOf: string;
  report: UscisFigure["report"];
  /** One table on that day, "Total" row included. Counts are rounded to the ten by USCIS. */
  groups: UscisFigure[];
  /** Everyone with DACA on each quarter's last day, oldest first. */
  history: UscisFigure[];
}

/** People with DACA on the newest quarter's last day, counted one way, with the total for every quarter held. */
export const getDacaActive = cache(async (table: DacaActiveTable): Promise<DacaActive | null> => {
  // The history comes from the state table: every report's tables carry the same total, and this one is always there.
  const [groups, history] = await Promise.all([readFigures("daca_active", table, "newest"), readItem("daca_active", "state", "Total")]);
  const first = groups[0];
  return first ? { asOf: first.period, report: first.report, groups, history } : null;
});

export interface DacaRequests {
  report: UscisFigure["report"];
  /** By fiscal year since 2012, this year's quarters, and since the start; `item` is all, initial or renewal. */
  periods: UscisFigure[];
}

export const getDacaRequests = cache(async (): Promise<DacaRequests | null> => {
  const periods = await readFigures("daca_requests", "period");
  const report = newestReport(periods);
  return report ? { report, periods } : null;
});

export interface DacaRequestPlaces {
  /** The totals run from August 15, 2012 to this day. */
  through: string;
  report: UscisFigure["report"];
  /** Accepted and approved, `item2` initial, renewal or all; the "Total" row included. */
  places: UscisFigure[];
}

/** DACA requests since the start, by birth country (the largest ones, then "All Others") or by state. */
export const getDacaRequestPlaces = cache(async (by: "country" | "state"): Promise<DacaRequestPlaces | null> => {
  const places = await readFigures("daca_requests", by, "newest");
  const first = places[0];
  return first ? { through: first.period, report: first.report, places } : null;
});

export interface TpsApplications {
  report: UscisFigure["report"];
  /** Each designated country in the newest fiscal year held: its quarters, and the year so far or whole. */
  countries: UscisFigure[];
  /** Every country together, in each quarter and fiscal year held, oldest first. */
  history: UscisFigure[];
}

/** TPS applications (I-821). Many small counts are withheld. */
export const getTpsApplications = cache(async (): Promise<TpsApplications | null> => {
  const all = await readFigures("tps", "country");
  const report = newestReport(all);
  if (!report) return null;
  const year = String(report.fy);
  return {
    report,
    countries: all.filter((f) => f.item !== "Total" && f.period.startsWith(year)),
    history: all.filter((f) => f.item === "Total"),
  };
});

export type HumanitarianFamily = "u_visa" | "t_visa" | "vawa" | "sij";

export interface HumanitarianPetitions {
  report: UscisFigure["report"];
  /**
   * By fiscal year since the first, and by quarter from October 2023. `item` is "all", or principal and family (U, T),
   * or spouse, child and parent (VAWA). Some petitions received are `early`.
   */
  petitions: UscisFigure[];
  /** U petitions only: bona fide determinations granted, and found ineligible, since fiscal year 2021. */
  bonaFide: UscisFigure[];
}

export const getHumanitarianPetitions = cache(async (family: HumanitarianFamily): Promise<HumanitarianPetitions | null> => {
  const [petitions, bonaFide] = await Promise.all([
    readFigures(family, family === "t_visa" ? "applications" : "petitions"),
    family === "u_visa" ? readFigures("u_visa", "bona_fide") : Promise.resolve<UscisFigure[]>([]),
  ]);
  const report = newestReport(petitions);
  return report ? { report, petitions, bonaFide } : null;
});

export interface SijTiming {
  report: UscisFigure["report"];
  /** Petitions waiting on the report's last day, by how long. */
  waiting: UscisFigure[];
  /** Approvals and denials with their average days, by month, and for the span each report covers. */
  decisions: UscisFigure[];
  /** Average days from receipt to a first look, by month (the first report gives one average in months). */
  firstTouch: UscisFigure[];
  /**
   * Evidence requests ("rfe") and denial notices ("noid"). A petition sent one in two months counts in both, so the
   * months are never added up: the span's own row is the total.
   */
  notices: UscisFigure[];
}

/** The juvenile petitions' waits, decisions and notices. Posted later than the other reports, so its quarter can lag. */
export const getSijTiming = cache(async (): Promise<SijTiming | null> => {
  const [waiting, decisions, firstTouch, notices] = await Promise.all([
    readFigures("sij_timing", "pending_by_wait", "newest"),
    readFigures("sij_timing", "decisions"),
    readFigures("sij_timing", "first_touch"),
    readFigures("sij_timing", "notices"),
  ]);
  const report = newestReport([...waiting, ...decisions]);
  return report ? { report, waiting, decisions, firstTouch, notices } : null;
});

export interface WaiverApplications {
  report: UscisFigure["report"];
  /** Each waiver form in every quarter held, oldest first: received, approved, denied and pending. */
  forms: UscisFigure[];
  /** The forms together, each quarter. */
  history: UscisFigure[];
}

/** Waiver applications by form (I-191, I-192, I-193, I-212, I-601, I-602, I-612), from October 2024. */
export const getWaiverApplications = cache(async (): Promise<WaiverApplications | null> => {
  const all = await readFigures("waivers", "form");
  const report = newestReport(all);
  return report ? { report, forms: all.filter((f) => f.item !== "Total"), history: all.filter((f) => f.item === "Total") } : null;
});

export interface Eb5Receipts {
  report: UscisFigure["report"];
  /** Every petition received, by month (`span` "month") and by fiscal year, oldest first. */
  total: UscisFigure[];
  /** The same for each investment category. */
  categories: UscisFigure[];
  /** Each category by country of birth: `item` the category, `item2` the country USCIS lists or "Rest of the World". */
  countries: UscisFigure[];
}

/**
 * EB-5 petitions received from October 2021: the I-526 (standalone investors) or the I-526E (regional center ones).
 * The categories are USCIS's own words, which changed in the report for FY2026 Q4 ("Rural Area" became "Rural"), so one
 * category's line breaks between fiscal years 2025 and 2026.
 */
export const getEb5Receipts = cache(async (form: "I-526" | "I-526E"): Promise<Eb5Receipts | null> => {
  const all = await readFigures("eb5_receipts", form);
  const report = newestReport(all);
  if (!report) return null;
  return {
    report,
    total: all.filter((f) => f.item === "Total"),
    categories: all.filter((f) => f.item !== "Total" && f.item2 === "Total"),
    countries: all.filter((f) => f.item !== "Total" && f.item2 !== "Total"),
  };
});
