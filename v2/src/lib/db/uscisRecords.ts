import "server-only";

import { cache } from "react";

import type { AsylumMonth, FearRow, I140PlaceRow, I407Row } from "@/lib/uscisRecords";
import { beforeFirstLoad } from "./firstLoad";
import { rows } from "./client";
import { numberUnlessNull } from "@convex/lib/readValues";

/**
 * USCIS's record files that pages chart (`scripts/ingest_uscis_quarterly.py --local`): the asylum offices' months and
 * fear screenings, and the I-140s by place. Each is a few thousand rows that end on a fixed day, so one read takes it. A file not
 * loaded yet answers empty; any other failed read throws, and each page names its own fallback (`softFail`).
 */

export const getAsylumMonths = cache(async (): Promise<AsylumMonth[]> => {
  const list = await rows<Record<string, unknown>>(
    "SELECT office, month, received, completed, pending FROM uscis_asylum_office_months",
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map((r) => ({
    office: String(r.office),
    month: String(r.month),
    received: numberUnlessNull(r.received),
    completed: numberUnlessNull(r.completed),
    pending: numberUnlessNull(r.pending),
  }));
});

export const getFearMonths = cache(async (): Promise<FearRow[]> => {
  const list = await rows<Record<string, unknown>>(
    "SELECT office, screening, month, established, not_established FROM uscis_fear_office_months",
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map((r) => ({
    office: String(r.office),
    screening: String(r.screening),
    month: String(r.month),
    established: numberUnlessNull(r.established),
    notEstablished: numberUnlessNull(r.not_established),
  }));
});

/** A year's full report where USCIS made one, its single quarters where it didn't, so no petition counts twice. */
const I140_REPORTS_USED =
  "((p.first_quarter = 1 AND p.last_quarter = 4) OR (p.first_quarter = p.last_quarter AND NOT EXISTS " +
  "(SELECT 1 FROM uscis_i140_places f WHERE f.fy = p.fy AND f.measure = p.measure AND f.place_kind = p.place_kind AND f.first_quarter = 1 AND f.last_quarter = 4)))";

/** I-140s by place, category and fiscal year, each row naming the quarters its year covers. `only` is one place. */
export const getI140Places = cache(async (only?: string): Promise<I140PlaceRow[]> => {
  const none = beforeFirstLoad<Record<string, unknown>[]>([]);
  const [reports, list] = await Promise.all([
    rows<Record<string, unknown>>(
      `SELECT DISTINCT fy, measure, place_kind, first_quarter, last_quarter FROM uscis_i140_places p WHERE ${I140_REPORTS_USED}`,
    ).catch(none),
    rows<Record<string, unknown>>(
      `SELECT fy, measure, place_kind, place, category, SUM(count) AS n FROM uscis_i140_places p WHERE ${I140_REPORTS_USED}` +
        (only === undefined ? "" : " AND place = ?") +
        " GROUP BY fy, measure, place_kind, place, category",
      only === undefined ? [] : [only],
    ).catch(none),
  ]);
  const covered = new Map<string, number[]>();
  for (const r of reports) {
    const key = `${r.fy}|${r.measure}|${r.place_kind}`;
    const full = Number(r.first_quarter) === 1 && Number(r.last_quarter) === 4;
    covered.set(key, [...(covered.get(key) ?? []), ...(full ? [1, 2, 3, 4] : [Number(r.first_quarter)])]);
  }
  return list.map((r) => ({
    fy: Number(r.fy),
    measure: String(r.measure) as I140PlaceRow["measure"],
    kind: String(r.place_kind) as I140PlaceRow["kind"],
    place: String(r.place),
    category: String(r.category),
    count: Number(r.n),
    quarters: covered.get(`${r.fy}|${r.measure}|${r.place_kind}`)?.sort((a, b) => a - b).join(",") ?? "",
  }));
});

/** Green cards given up (Form I-407), by office and quarter: a few hundred rows. */
export const getI407Rows = cache(async (): Promise<I407Row[]> => {
  const list = await rows<Record<string, unknown>>("SELECT fy, quarter_end, office, code, place, processed FROM uscis_i407_offices").catch(
    beforeFirstLoad<Record<string, unknown>[]>([]),
  );
  return list.map((r) => ({
    fy: Number(r.fy),
    quarterEnd: String(r.quarter_end),
    office: String(r.office),
    code: String(r.code),
    place: String(r.place),
    processed: numberUnlessNull(r.processed),
  }));
});
