import "server-only";

import { cache } from "react";

import { byPeriod, type FigureFamily, type FigureSpan, type UscisFigure, type WithheldMark } from "@/lib/uscisFigures";

import { rows } from "./client";
import { beforeFirstLoad } from "./firstLoad";

/**
 * USCIS's quarterly DACA, TPS, U, T, VAWA and juvenile (SIJ) reports, as `scripts/ingest_uscis_quarterly.py` stores
 * them: one figure a row in `uscis_quarterly_figures`, every report's own printing kept.
 *
 * USCIS restates earlier periods, so each period is read whole from the newest report that printed it.
 * `uscis_figure_periods` names that report, one row a period, which makes the read a key lookup in both tables: it
 * touches the rows it returns. Never sum or join `uscis_quarterly_figures` without it, or a period counts once for
 * every report that printed it.
 *
 * Each reader answers null before the first load and throws when the database can't be read.
 */

const COLUMNS = "f.breakdown, f.item, f.item2, f.span, f.period, f.measure, f.value, f.withheld, f.fy, f.quarter, f.quarter_end, f.source_file";
// CROSS JOIN keeps SQLite on this order: the periods first, then each one's figures by key.
const NEWEST_PRINTING =
  "FROM uscis_figure_periods p CROSS JOIN uscis_quarterly_figures f ON f.family = p.family AND f.fy = p.fy" +
  " AND f.quarter = p.quarter AND f.breakdown = p.breakdown AND f.period = p.period";

function figure(r: Record<string, unknown>): UscisFigure {
  return {
    breakdown: String(r.breakdown),
    item: String(r.item),
    item2: String(r.item2 ?? ""),
    span: String(r.span) as FigureSpan,
    period: String(r.period),
    measure: String(r.measure),
    value: r.value === null || r.value === undefined ? null : Number(r.value),
    withheld: r.withheld ? (String(r.withheld) as WithheldMark) : null,
    report: { fy: Number(r.fy), quarter: Number(r.quarter), quarterEnd: String(r.quarter_end), file: String(r.source_file) },
  };
}

/** One table of one family: every period it has, or only the newest (a day's snapshot, a total since the start). */
async function readFigures(family: FigureFamily, breakdown: string, only?: "newest"): Promise<UscisFigure[]> {
  const list = await rows<Record<string, unknown>>(
    `SELECT ${COLUMNS} ${NEWEST_PRINTING} WHERE p.family = ? AND p.breakdown = ?` +
      (only ? " AND p.period = (SELECT MAX(period) FROM uscis_figure_periods WHERE family = ? AND breakdown = ?)" : ""),
    only ? [family, breakdown, family, breakdown] : [family, breakdown],
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map(figure).sort(byPeriod);
}

/** One item's figures in every period, such as the totals behind a trend: a row or two a period. */
async function readItem(family: FigureFamily, breakdown: string, item: string): Promise<UscisFigure[]> {
  const list = await rows<Record<string, unknown>>(
    `SELECT ${COLUMNS} ${NEWEST_PRINTING} WHERE p.family = ? AND p.breakdown = ? AND f.item = ?`,
    [family, breakdown, item],
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map(figure).sort(byPeriod);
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

/** TPS applications (I-821). Many small counts are withheld: read each figure's `withheld` before drawing it. */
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
   * or spouse, child and parent (VAWA). Ask `receiptsMayRise` before drawing the newest petitions received.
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
