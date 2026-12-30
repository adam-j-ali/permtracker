import "server-only";
import { packAwaiting, type AwaitingHistory } from "@/lib/awaitingHistory";

import { cache } from "react";

import { one, rows } from "./client";
import type { AwaitingCell, ClassCountryCell, OfficeQuarter, OfficeRow } from "@/lib/uscisQuarterlyShape";
import type { FormQuarterRow } from "@/lib/uscisForms";
import type { OfficeFormRows } from "@/lib/officeFormCounts";
import { caseYears, type CaseYears, type QuarterCounts } from "@/lib/uscisYears";
import { beforeFirstLoad } from "./firstLoad";

/**
 * USCIS's quarterly performance workbooks, as `scripts/ingest_uscis_quarterly.py`
 * stored them: every form's median months and workload per quarter, the
 * I-485 by field office, approved petitions awaiting a visa number, and I-140
 * receipts by class and country of birth, plus the historical median
 * factsheet in `perm_docs`.
 *
 * A reader returns null when its table is empty, and the pages render a
 * visible empty state naming the file that has not arrived. The newest
 * quarter's read throws when the database can't be read, so a page keeps its
 * last good render and never stores "not arrived" for a file that has; the
 * older readers below still answer empty for that, until each is moved.
 * Nothing here falls back to a slower query: there is no slower query, the
 * workbook is the only source, and a page that quietly showed last quarter's
 * figure under this quarter's date would be the defect these ingests exist
 * to end.
 */

export interface UscisFormRow {
  form: string;
  title: string;
  category: string;
  received: number | null;
  approved: number | null;
  denied: number | null;
  completed: number | null;
  pending: number | null;
  medianMonths: number | null;
  ytdReceived: number | null;
  ytdCompleted: number | null;
  ytdPending: number | null;
}

export interface UscisFormQuarter {
  fy: number;
  quarter: number;
  quarterStart: string;
  quarterEnd: string;
  sourceFile: string;
  /** Every form row except the service-wide TOTAL. */
  forms: UscisFormRow[];
  /** The service-wide TOTAL row USCIS prints, or null if the sheet lacked one. */
  total: UscisFormRow | null;
}

/**
 * The first fiscal year the form and office pages draw. The tables also hold the older printings (from FY2013), which
 * name their lines and offices differently; the master search reads those.
 */
export const PAGES_FROM_FY = 2024;

const num = (v: unknown): number | null =>
  v === null || v === undefined || v === "" ? null : Number(v);
/** A median: USCIS prints 0.0 where it computed none (every quarter of some forms), which is no figure, not zero months. */
const median = (v: unknown): number | null => {
  const n = num(v);
  return n === null || n <= 0 ? null : n;
};

function formRow(r: Record<string, unknown>): UscisFormRow {
  return {
    form: String(r.form),
    title: String(r.title),
    category: String(r.category ?? ""),
    received: num(r.received),
    approved: num(r.approved),
    denied: num(r.denied),
    completed: num(r.completed),
    pending: num(r.pending),
    medianMonths: median(r.median_months),
    ytdReceived: num(r.ytd_received),
    ytdCompleted: num(r.ytd_completed),
    ytdPending: num(r.ytd_pending),
  };
}

/** The newest quarter held, with every form USCIS listed in it. Null only when none is held. */
export const getUscisFormQuarter = cache(async (): Promise<UscisFormQuarter | null> => {
  const head = await one<{ fy: number; quarter: number }>(
    "SELECT fy, quarter FROM uscis_form_quarters ORDER BY fy DESC, quarter DESC LIMIT 1",
  ).catch(beforeFirstLoad(null));
  if (!head) return null;
  const list = await rows<Record<string, unknown>>(
    `SELECT form, title, category, quarter_start, quarter_end, source_file,
            received, approved, denied, completed, pending, median_months,
            ytd_received, ytd_completed, ytd_pending
       FROM uscis_form_quarters WHERE fy = ? AND quarter = ?
       ORDER BY rowid`,
    [head.fy, head.quarter],
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  if (list.length === 0) return null;
  const first = list[0]!;
  const all = list.map(formRow);
  return {
    fy: Number(head.fy),
    quarter: Number(head.quarter),
    quarterStart: String(first.quarter_start),
    quarterEnd: String(first.quarter_end),
    sourceFile: String(first.source_file),
    forms: all.filter((r) => r.form !== "TOTAL"),
    total: all.find((r) => r.form === "TOTAL") ?? null,
  };
});

export interface UscisFormHistoryPoint {
  fy: number;
  quarter: number;
  quarterEnd: string;
  title: string;
  medianMonths: number | null;
  pending: number | null;
  received: number | null;
  completed: number | null;
}

/** Every quarter held for one form, oldest first, one point per title row. */
export const getUscisFormHistory = cache(async (form: string): Promise<UscisFormHistoryPoint[]> => {
  const list = await rows<Record<string, unknown>>(
    `SELECT fy, quarter, quarter_end, title, median_months, pending, received, completed
       FROM uscis_form_quarters WHERE form = ? AND fy >= ? ORDER BY fy, quarter, rowid`,
    [form, PAGES_FROM_FY],
  ).catch(beforeFirstLoad([]));
  return list.map((r) => ({
    fy: Number(r.fy),
    quarter: Number(r.quarter),
    quarterEnd: String(r.quarter_end),
    title: String(r.title),
    medianMonths: median(r.median_months),
    pending: num(r.pending),
    received: num(r.received),
    completed: num(r.completed),
  }));
});

/**
 * Every quarterly row USCIS printed for one form, every title, oldest first:
 * what a form's own page draws. It throws on a failed read, as every reader
 * in this file does, so the page keeps its last good render instead of drawing
 * a form USCIS reports on as one with no record.
 */
export const getUscisFormRows = cache(async (form: string): Promise<FormQuarterRow[]> => {
  const list = await rows<Record<string, unknown>>(
    `SELECT fy, quarter, quarter_end, title, received, approved, denied, completed, pending, median_months
       FROM uscis_form_quarters WHERE form = ? AND fy >= ? ORDER BY fy, quarter, rowid`,
    [form, PAGES_FROM_FY],
  );
  return list.map((r) => ({
    fy: Number(r.fy),
    quarter: Number(r.quarter),
    quarterEnd: String(r.quarter_end),
    title: String(r.title),
    received: num(r.received),
    approved: num(r.approved),
    denied: num(r.denied),
    completed: num(r.completed),
    pending: num(r.pending),
    medianMonths: median(r.median_months),
  }));
});

/**
 * One form's whole fiscal years, every line it's printed in added up, from the first quarter held (FY2013), unbounded by
 * PAGES_FROM_FY: a renamed line still belongs to the same form's year. Throws on a failed read.
 */
export const getUscisFormYears = cache(async (form: string): Promise<CaseYears> => {
  const list = await rows<Record<string, unknown>>(
    "SELECT fy, quarter, title, received, approved, denied, completed, pending FROM uscis_form_quarters WHERE form = ? ORDER BY fy, quarter",
    [form],
  );
  return caseYears(list.map((r) => ({ ...yearCounts(r), line: String(r.title) })), form);
});

function yearCounts(r: Record<string, unknown>): QuarterCounts {
  return {
    fy: Number(r.fy),
    quarter: Number(r.quarter),
    received: num(r.received),
    approved: num(r.approved),
    denied: num(r.denied),
    completed: num(r.completed),
    pending: num(r.pending),
  };
}

export interface UscisFormMedian {
  form: string;
  title: string;
  medianMonths: number;
  fy: number;
  quarter: number;
  quarterEnd: string;
  pending: number | null;
  completed: number | null;
}

/**
 * The newest quarterly median for one form, optionally one of its title rows
 * (`"I-485"` with `"Employment"` picks the employment-based line). Null when
 * USCIS printed N/A for it, so a caller shows nothing rather than a dash.
 */
export const getUscisFormMedian = cache(
  async (form: string, titleContains?: string): Promise<UscisFormMedian | null> => {
    const r = await one<Record<string, unknown>>(
      `SELECT form, title, median_months, fy, quarter, quarter_end, pending, completed
         FROM uscis_form_quarters
        WHERE form = ? AND fy >= ? AND median_months > 0${titleContains ? " AND title LIKE ?" : ""}
        ORDER BY fy DESC, quarter DESC LIMIT 1`,
      titleContains ? [form, PAGES_FROM_FY, `%${titleContains}%`] : [form, PAGES_FROM_FY],
    ).catch(beforeFirstLoad(null));
    if (!r || r.median_months === null || r.median_months === undefined) return null;
    return {
      form: String(r.form),
      title: String(r.title),
      medianMonths: Number(r.median_months),
      fy: Number(r.fy),
      quarter: Number(r.quarter),
      quarterEnd: String(r.quarter_end),
      pending: num(r.pending),
      completed: num(r.completed),
    };
  },
);

/** One form's median months for its newest quarters, oldest first: the trend under the newest median. */
export const getUscisFormMedianSeries = cache(async (form: string, quarters = 8): Promise<{ fy: number; quarter: number; months: number }[]> => {
  const got = await rows<Record<string, unknown>>(
    `SELECT fy, quarter, median_months FROM uscis_form_quarters
      WHERE form = ? AND fy >= ? AND median_months > 0
      ORDER BY fy DESC, quarter DESC LIMIT ?`,
    [form, PAGES_FROM_FY, quarters],
  ).catch(beforeFirstLoad([] as Record<string, unknown>[]));
  return got
    .map((r) => ({ fy: Number(r.fy), quarter: Number(r.quarter), months: Number(r.median_months) }))
    .filter((r) => Number.isFinite(r.months))
    .reverse();
});

// ---------------------------------------------------------------------------
// The I-485 by office
// ---------------------------------------------------------------------------

export interface I485Offices {
  fy: number;
  quarter: number;
  quarterEnd: string;
  sourceFile: string;
  /** The Total row USCIS prints (code ALL), or null. */
  total: OfficeRow | null;
  /** Every office and service center, the Total excluded. */
  offices: OfficeRow[];
  /** The previous quarter's employment pending by code, for movement, if held. */
  previous: { fy: number; quarter: number; empPendingByCode: Record<string, number | null> } | null;
}

const OFFICE_COLS = [
  "fam_received", "fam_approved", "fam_denied", "fam_pending",
  "emp_received", "emp_approved", "emp_denied", "emp_pending",
  "hum_received", "hum_approved", "hum_denied", "hum_pending",
  "oth_received", "oth_approved", "oth_denied", "oth_pending",
  "all_received", "all_approved", "all_denied", "all_pending",
] as const;

// Each column beside its camel-case name, worked out once: a page reads about a thousand rows of twenty.
const OFFICE_FIELDS = OFFICE_COLS.map((c) => [c.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase()), c] as const);

function officeRow(r: Record<string, unknown>): OfficeRow {
  const out: Record<string, unknown> = {
    state: String(r.state ?? ""),
    office: String(r.office),
    code: String(r.code),
    suppressed: Number(r.suppressed ?? 0),
  };
  for (const [field, c] of OFFICE_FIELDS) out[field] = num(r[c]);
  return out as unknown as OfficeRow;
}

export const getI485Offices = cache(async (): Promise<I485Offices | null> => {
  const heads = await rows<{ fy: number; quarter: number }>(
    "SELECT DISTINCT fy, quarter FROM uscis_i485_offices ORDER BY fy DESC, quarter DESC LIMIT 2",
  ).catch(beforeFirstLoad([]));
  const head = heads[0];
  if (!head) return null;
  const list = await rows<Record<string, unknown>>(
    `SELECT state, office, code, suppressed, quarter_end, source_file, ${OFFICE_COLS.join(", ")}
       FROM uscis_i485_offices WHERE fy = ? AND quarter = ? ORDER BY rowid`,
    [head.fy, head.quarter],
  ).catch(beforeFirstLoad([]));
  if (list.length === 0) return null;
  const all = list.map(officeRow);
  let previous: I485Offices["previous"] = null;
  const prev = heads[1];
  if (prev) {
    const prevRows = await rows<{ code: string; emp_pending: number | null }>(
      "SELECT code, emp_pending FROM uscis_i485_offices WHERE fy = ? AND quarter = ?",
      [prev.fy, prev.quarter],
    ).catch(beforeFirstLoad([]));
    previous = {
      fy: Number(prev.fy),
      quarter: Number(prev.quarter),
      empPendingByCode: Object.fromEntries(prevRows.map((r) => [String(r.code), num(r.emp_pending)])),
    };
  }
  const first = list[0]!;
  return {
    fy: Number(head.fy),
    quarter: Number(head.quarter),
    quarterEnd: String(first.quarter_end),
    sourceFile: String(first.source_file),
    total: all.find((r) => r.code === "ALL") ?? null,
    offices: all.filter((r) => r.code !== "ALL"),
    previous,
  };
});


/**
 * Every quarter of the office file from PAGES_FROM_FY, oldest first: the years an office's own page draws. One
 * read of a small table, a hundred rows a quarter. With `code`, that office's rows and the newest quarter's.
 */
export const getI485OfficeQuarters = cache(async (code?: string): Promise<OfficeQuarter[]> => {
  // One office's page shows its own quarters and the others in the newest one only, a tenth of the rows.
  const only = code ? " AND (code = ? OR (fy, quarter) = (SELECT fy, quarter FROM uscis_i485_offices ORDER BY fy DESC, quarter DESC LIMIT 1))" : "";
  const list = await rows<Record<string, unknown>>(
    `SELECT fy, quarter, state, office, code, suppressed, quarter_end, source_file, ${OFFICE_COLS.join(", ")}
       FROM uscis_i485_offices WHERE fy >= ?${only} ORDER BY fy, quarter, rowid`,
    code ? [PAGES_FROM_FY, code] : [PAGES_FROM_FY],
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  const out: Array<OfficeQuarter & { byCode: Record<string, OfficeRow> }> = [];
  for (const r of list) {
    const fy = Number(r.fy);
    const quarter = Number(r.quarter);
    let q = out[out.length - 1];
    if (!q || q.fy !== fy || q.quarter !== quarter) {
      q = { fy, quarter, quarterEnd: String(r.quarter_end), sourceFile: String(r.source_file), byCode: {} };
      out.push(q);
    }
    q.byCode[String(r.code)] = officeRow(r);
  }
  return out;
});

// ---------------------------------------------------------------------------
// The I-130 by office, every quarter
// ---------------------------------------------------------------------------

export interface OfficeSeries {
  /** Oldest first. */
  quarters: { fy: number; quarter: number }[];
  /** By office code: received, approved, denied and still waiting a quarter, quarter after quarter; null where withheld or not listed. */
  byCode: Record<string, (number | null)[]>;
}

/** Every office's I-130 counts in every quarter held from PAGES_FROM_FY, about a hundred rows a quarter. */
export const getI130OfficeSeries = cache(async (): Promise<OfficeSeries> => {
  const list = await rows<Record<string, unknown>>(
    `SELECT fy, quarter, code, all_received, all_approved, all_denied, all_pending
       FROM uscis_i130_offices WHERE fy >= ? ORDER BY fy, quarter`,
    [PAGES_FROM_FY],
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  const quarters: OfficeSeries["quarters"] = [];
  const at = list.map((r) => {
    const [fy, quarter] = [Number(r.fy), Number(r.quarter)];
    const last = quarters.at(-1);
    if (!last || last.fy !== fy || last.quarter !== quarter) quarters.push({ fy, quarter });
    return quarters.length - 1;
  });
  const byCode: OfficeSeries["byCode"] = {};
  // An office the newest quarter doesn't list is left out, so its blanks never read as withheld cells.
  const listed = new Set(list.filter((_, i) => at[i] === quarters.length - 1).map((r) => String(r.code)));
  list.forEach((r, i) => {
    if (!listed.has(String(r.code))) return;
    const counts = (byCode[String(r.code)] ??= Array<number | null>(quarters.length * 4).fill(null));
    counts.splice(at[i]! * 4, 4, num(r.all_received), num(r.all_approved), num(r.all_denied), num(r.all_pending));
  });
  return { quarters, byCode };
});

// ---------------------------------------------------------------------------
// The N-400 and the I-130 by office
// ---------------------------------------------------------------------------

/** Each form USCIS counts office by office in a file of its own. */
const OFFICE_FORM_TABLES = { "N-400": "uscis_n400_offices", "I-130": "uscis_i130_offices" } as const;

/**
 * One office's rows of a form for every quarter its office file holds (oldest first), and which quarter is newest, so the
 * page can tell an office USCIS stopped listing from one it lists. The file's Total columns (the N-400's civilian and
 * military together, the I-130's two groups of relatives together); a withheld cell is null. Throws on a failed read:
 * the office page names it, never draws it as zeros.
 */
async function officeFormQuarters(form: keyof typeof OFFICE_FORM_TABLES, code: string): Promise<OfficeFormRows> {
  const table = OFFICE_FORM_TABLES[form];
  const heads = await rows<{ fy: number; quarter: number }>(
    `SELECT DISTINCT fy, quarter FROM ${table} ORDER BY fy DESC, quarter DESC LIMIT 1`,
  ).catch(beforeFirstLoad<{ fy: number; quarter: number }[]>([]));
  const [head] = heads;
  if (!head) return { newest: null, rows: [] };
  const list = await rows<Record<string, unknown>>(
    `SELECT fy, quarter, quarter_end, source_file, all_received, all_approved, all_denied, all_pending
       FROM ${table}
      WHERE code = ?
      ORDER BY fy, quarter`,
    [code],
  );
  return {
    newest: { fy: Number(head.fy), quarter: Number(head.quarter) },
    rows: list.map((r) => ({
      fy: Number(r.fy),
      quarter: Number(r.quarter),
      quarterEnd: String(r.quarter_end),
      sourceFile: String(r.source_file),
      received: num(r.all_received),
      approved: num(r.all_approved),
      denied: num(r.all_denied),
      pending: num(r.all_pending),
    })),
  };
}

/** Each form USCIS counts office by office, with the table its office file fills. */
const OFFICE_YEAR_TABLES = { "I-485": "uscis_i485_offices", ...OFFICE_FORM_TABLES } as const;

/**
 * One office's whole fiscal years of a form, by the office file's Total columns, from its first quarter held (FY2014),
 * unbounded by PAGES_FROM_FY. The office's own rows only, so the file's national Total is never added in. Throws.
 */
export const getOfficeCaseYears = cache(async (form: keyof typeof OFFICE_YEAR_TABLES, code: string): Promise<CaseYears> => {
  const list = await rows<Record<string, unknown>>(
    `SELECT fy, quarter, all_received AS received, all_approved AS approved, all_denied AS denied, all_pending AS pending
       FROM ${OFFICE_YEAR_TABLES[form]} WHERE code = ? ORDER BY fy, quarter`,
    [code],
  );
  return caseYears(list.map(yearCounts));
});

export const getN400OfficeQuarters = cache((code: string) => officeFormQuarters("N-400", code));
export const getI130OfficeQuarters = cache((code: string) => officeFormQuarters("I-130", code));

/** One office's I-130s (or N-400s) in the newest quarter: every figure for the form page's table, most waiting first. */
export interface I130OfficeRow {
  code: string;
  office: string;
  state: string;
  received: number | null;
  approved: number | null;
  denied: number | null;
  pending: number | null;
  /** Of those pending: spouses, parents and children under 21 of US citizens, and the family preference relatives. */
  immediatePending: number | null;
  otherPending: number | null;
}

export interface I130Offices {
  quarterEnd: string;
  sourceFile: string;
  /** USCIS's own Grand Total row, never withheld. */
  total: I130OfficeRow & { pending: number };
  offices: I130OfficeRow[];
}

/**
 * Every office of a form's office file in its newest quarter, a hundred rows by its key. Null before the first load.
 * Only the I-130's file splits the waiting by relative; the others read those two as null.
 */
async function officeCounts(form: keyof typeof OFFICE_FORM_TABLES): Promise<I130Offices | null> {
  const table = OFFICE_FORM_TABLES[form];
  const [head] = await rows<{ fy: number; quarter: number }>(
    `SELECT fy, quarter FROM ${table} ORDER BY fy DESC, quarter DESC LIMIT 1`,
  ).catch(beforeFirstLoad<{ fy: number; quarter: number }[]>([]));
  if (!head) return null;
  const relatives = form === "I-130" ? "imm_pending, oth_pending" : "NULL AS imm_pending, NULL AS oth_pending";
  const list = await rows<Record<string, unknown>>(
    `SELECT code, office, state, quarter_end, source_file, all_received, all_approved, all_denied, all_pending,
            ${relatives}
       FROM ${table} WHERE fy = ? AND quarter = ? ORDER BY all_pending DESC, code`,
    [head.fy, head.quarter],
  );
  const all = list.map((r) => ({
    code: String(r.code), office: String(r.office), state: String(r.state),
    received: num(r.all_received), approved: num(r.all_approved), denied: num(r.all_denied), pending: num(r.all_pending),
    immediatePending: num(r.imm_pending), otherPending: num(r.oth_pending),
  }));
  const total = all.find((r) => r.code === "ALL");
  if (!total || total.pending === null) return null;
  return {
    quarterEnd: String(list[0]!.quarter_end), sourceFile: String(list[0]!.source_file), total: { ...total, pending: total.pending },
    offices: all.filter((r) => r.code !== "ALL"),
  };
}

export const getI130Offices = cache(() => officeCounts("I-130"));
export const getN400Offices = cache(() => officeCounts("N-400"));

/** Where the waiting I-130s were at one quarter's end, by USCIS's count. */
export interface I130Where {
  quarterEnd: string;
  /** The five service centers, together. */
  centers: number;
  /** Every field office, together. */
  field: number;
  /** Every waiting I-130: the two above, the National Benefits Center and cells too small to print. */
  total: number;
}

/** The last `quarters` quarter ends, oldest first. The file holds about a hundred rows a quarter. A failed read throws. */
export const getI130Where = cache(async (quarters = 4): Promise<I130Where[]> => {
  const got = await rows<Record<string, unknown>>(
    `SELECT quarter_end,
            SUM(CASE WHEN state = 'Service Center by State' THEN all_pending END) AS centers,
            SUM(CASE WHEN state <> 'Service Center by State' AND code NOT IN ('NBC', 'ALL') THEN all_pending END) AS field,
            SUM(CASE WHEN code = 'ALL' THEN all_pending END) AS total
       FROM uscis_i130_offices GROUP BY quarter_end ORDER BY quarter_end DESC LIMIT ?`,
    [quarters],
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return got
    .flatMap((r) => {
      const [centers, field, total] = [num(r.centers), num(r.field), num(r.total)];
      return centers === null || field === null || total === null ? [] : [{ quarterEnd: String(r.quarter_end), centers, field, total }];
    })
    .reverse();
});

/**
 * Each form USCIS posts a time for at every field office, the office file that ranks those offices and its column of
 * cases waiting. USCIS counts no N-600 or N-600K by office, so the N-400's count, the same offices' citizenship work,
 * ranks them.
 */
const OFFICE_PENDING = {
  "N-400": { table: "uscis_n400_offices", pending: "all_pending" },
  "N-600": { table: "uscis_n400_offices", pending: "all_pending" },
  "N-600K": { table: "uscis_n400_offices", pending: "all_pending" },
  // Family-based: the one I-485 category USCIS posts a time for office by office.
  "I-485": { table: "uscis_i485_offices", pending: "fam_pending" },
} as const;

export type OfficeRankedForm = keyof typeof OFFICE_PENDING;

export const isOfficeRankedForm = (form: string): form is OfficeRankedForm => Object.hasOwn(OFFICE_PENDING, form);

/**
 * Office codes, most cases pending first, in the newest quarter of USCIS's office file for the form: the busiest
 * office a form page's posted-time line opens on. Offices with a withheld count are left out. Empty before the file's
 * first load; a failed read throws. A seek on the table's key, a hundred rows.
 */
export const getOfficesByPending = cache(async (form: OfficeRankedForm): Promise<string[]> => {
  const { table, pending } = OFFICE_PENDING[form];
  const list = await rows<{ code: string }>(
    `SELECT o.code FROM ${table} o
       JOIN (SELECT fy, quarter FROM ${table} ORDER BY fy DESC, quarter DESC LIMIT 1) h ON o.fy = h.fy AND o.quarter = h.quarter
      WHERE o.${pending} IS NOT NULL
      ORDER BY o.${pending} DESC, o.code`,
  ).catch(beforeFirstLoad<{ code: string }[]>([]));
  return list.map((r) => String(r.code));
});

// ---------------------------------------------------------------------------
// Awaiting a visa number
// ---------------------------------------------------------------------------

export interface EbAwaitingVisa {
  /** "2026-06": the month USCIS states on the sheet. */
  asOf: string;
  sourceFile: string;
  cells: AwaitingCell[];
  previous: { asOf: string; cells: AwaitingCell[] } | null;
}

export const getEbAwaitingVisa = cache(async (): Promise<EbAwaitingVisa | null> => {
  const heads = await rows<{ as_of: string }>(
    "SELECT DISTINCT as_of FROM uscis_eb_awaiting_visa ORDER BY as_of DESC LIMIT 2",
  ).catch(beforeFirstLoad([]));
  const head = heads[0];
  if (!head) return null;
  const read = async (asOf: string) =>
    (await rows<Record<string, unknown>>(
      "SELECT country, category, count, source_file FROM uscis_eb_awaiting_visa WHERE as_of = ?",
      [asOf],
    ).catch(beforeFirstLoad([]))).map((r) => ({
      country: String(r.country), category: String(r.category), count: Number(r.count),
      sourceFile: String(r.source_file),
    }));
  const current = await read(String(head.as_of));
  if (current.length === 0) return null;
  const prevHead = heads[1];
  const previous = prevHead ? await read(String(prevHead.as_of)) : [];
  return {
    asOf: String(head.as_of),
    sourceFile: current[0]!.sourceFile,
    cells: current.map(({ country, category, count }) => ({ country, category, count })),
    previous: prevHead && previous.length
      ? { asOf: String(prevHead.as_of), cells: previous.map(({ country, category, count }) => ({ country, category, count })) }
      : null,
  };
});

/**
 * Every count of approved petitions waiting that's held, packed for a reader to compare the newest with any of them:
 * the counts' days oldest first, each "country|category" key once, and a row of counts per day (null where a cell
 * wasn't published). The table holds a few dozen rows a count.
 */
export const getEbAwaitingHistory = cache(async (): Promise<AwaitingHistory> => {
  const got = await rows<{ as_of: string; country: string; category: string; count: number | string }>(
    "SELECT as_of, country, category, count FROM uscis_eb_awaiting_visa WHERE as_of >= ? ORDER BY as_of",
    // A fiscal year starts in October. The older sheets count the 4th and 5th preferences whole, so they'd break a line.
    [`${PAGES_FROM_FY - 1}-10`],
  ).catch(beforeFirstLoad([]));
  return packAwaiting(got.map((r) => ({ asOf: String(r.as_of), country: String(r.country), category: String(r.category), count: Number(r.count) })));
});

// ---------------------------------------------------------------------------
// I-140 receipts by class and country
// ---------------------------------------------------------------------------

export interface I140ClassCountry {
  /** "2026-Q3": the file's quarter. */
  asOf: string;
  sourceFile: string;
  countries: string[];
  years: number[];
  cells: ClassCountryCell[];
}

export const getI140ClassCountry = cache(async (): Promise<I140ClassCountry | null> => {
  const head = await one<{ as_of: string }>(
    "SELECT as_of FROM uscis_i140_class_country ORDER BY as_of DESC LIMIT 1",
  ).catch(beforeFirstLoad(null));
  if (!head) return null;
  const list = await rows<Record<string, unknown>>(
    "SELECT country, preference, measure, fy, count, source_file FROM uscis_i140_class_country WHERE as_of = ?",
    [head.as_of],
  ).catch(beforeFirstLoad([]));
  if (list.length === 0) return null;
  const cells = list.map((r) => ({
    country: String(r.country), preference: String(r.preference), measure: String(r.measure),
    fy: Number(r.fy), count: Number(r.count),
  }));
  return {
    asOf: String(head.as_of),
    sourceFile: String(list[0]!.source_file),
    countries: [...new Set(cells.map((c) => c.country))],
    years: [...new Set(cells.map((c) => c.fy))].sort((a, b) => a - b),
    cells,
  };
});

// ---------------------------------------------------------------------------
// The historical factsheet
// ---------------------------------------------------------------------------

export interface HistoricalMedianRow {
  form: string;
  basis: string;
  /** One value per entry of `years`. */
  months: number[];
}

export interface HistoricalMedians {
  /** USCIS's own "Data as of" date on the factsheet. */
  asOf: string;
  years: number[];
  rows: HistoricalMedianRow[];
  note: string;
  source: string;
}

/**
 * USCIS's FY2016 to FY2024 median factsheet, from `perm_docs`. No age
 * cutoff: it is a static publication with its own as-of date printed on it,
 * and the page prints that date rather than ours.
 */
export const getHistoricalMedians = cache(async (): Promise<HistoricalMedians | null> => {
  const r = await one<{ json: string }>(
    "SELECT json FROM perm_docs WHERE key = ?", ["uscis_historical_pt"],
  ).catch(beforeFirstLoad(null));
  if (!r) return null;
  try {
    const d = JSON.parse(String(r.json)) as Partial<HistoricalMedians>;
    if (!d.asOf || !Array.isArray(d.years) || !Array.isArray(d.rows)) return null;
    return {
      asOf: String(d.asOf),
      years: d.years.map(Number),
      rows: d.rows.map((row) => ({
        form: String(row.form), basis: String(row.basis), months: (row.months ?? []).map(Number),
      })),
      note: String(d.note ?? ""),
      source: String(d.source ?? ""),
    };
  } catch {
    return null;
  }
});

// ---------------------------------------------------------------------------
// Approved family petitions waiting for a visa number
// ---------------------------------------------------------------------------

export interface FamilyAwaitingVisa {
  asOf: string;
  sourceFile: string;
  cells: AwaitingCell[];
  /** Every quarter held, oldest first: the total and each category's, over all countries. */
  history: { asOf: string; category: string; count: number }[];
}

/** The newest quarter's cells and each earlier quarter's totals: 36 rows and 6 a quarter. Null before the first load. */
export const getFamilyAwaitingVisa = cache(async (): Promise<FamilyAwaitingVisa | null> => {
  const list = await rows<Record<string, unknown>>(
    `SELECT as_of, country, category, count, source_file FROM uscis_family_awaiting_visa
      WHERE country = 'TOTAL'
         OR (fy, quarter) = (SELECT fy, quarter FROM uscis_family_awaiting_visa ORDER BY fy DESC, quarter DESC LIMIT 1)
      ORDER BY fy, quarter`,
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  const last = list[list.length - 1];
  if (!last) return null;
  const asOf = String(last.as_of);
  return {
    asOf,
    sourceFile: String(last.source_file),
    cells: list
      .filter((r) => String(r.as_of) === asOf)
      .map((r) => ({ country: String(r.country), category: String(r.category), count: Number(r.count) })),
    history: list
      .filter((r) => String(r.country) === "TOTAL")
      .map((r) => ({ asOf: String(r.as_of), category: String(r.category), count: Number(r.count) })),
  };
});

// ---------------------------------------------------------------------------
// The net backlog, premium requests and pending work permits
// ---------------------------------------------------------------------------

export interface NetBacklogRow {
  asOf: string;
  fy: number;
  quarter: number;
  /** `net_backlog` (form TOTAL is every form) or `frontlog` (form ALL, not yet opened). */
  measure: "net_backlog" | "frontlog";
  form: string;
  title: string;
  /** Rounded to hundreds by USCIS (the frontlog isn't always); null where it prints N/A. */
  value: number | null;
}

/** Every quarter's net backlog by form and frontlog, oldest first. A few hundred rows, read by its key. */
export const getNetBacklog = cache(async (): Promise<NetBacklogRow[]> => {
  const list = await rows<Record<string, unknown>>(
    "SELECT fy, quarter, as_of, measure, form, title, value FROM uscis_net_backlog ORDER BY fy, quarter, measure, form, title",
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map((r) => ({
    asOf: String(r.as_of),
    fy: Number(r.fy),
    quarter: Number(r.quarter),
    measure: r.measure === "frontlog" ? "frontlog" : "net_backlog",
    form: String(r.form),
    title: String(r.title),
    value: num(r.value),
  }));
});

export interface PremiumRequestRow {
  quarterEnd: string;
  fy: number;
  quarter: number;
  /** A form number, or ALL for USCIS's total. */
  form: string;
  concurrent: number;
  upgrade: number;
  total: number;
}

/** Every quarter's premium processing requests by form, oldest first: a handful of rows a quarter. */
export const getPremiumRequests = cache(async (): Promise<PremiumRequestRow[]> => {
  const list = await rows<Record<string, unknown>>(
    "SELECT fy, quarter, quarter_end, form, concurrent, upgrade, total FROM uscis_i907_premium ORDER BY fy, quarter, form",
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map((r) => ({
    quarterEnd: String(r.quarter_end),
    fy: Number(r.fy),
    quarter: Number(r.quarter),
    form: String(r.form),
    concurrent: Number(r.concurrent),
    upgrade: Number(r.upgrade),
    total: Number(r.total),
  }));
});

export interface PendingDaysRow {
  asOf: string;
  fy: number;
  quarter: number;
  filing: "initial" | "renewal";
  scope: "all" | "c8";
  /** The range of days as USCIS prints it, with its bounds. */
  bucket: string;
  daysMin: number;
  daysMax: number | null;
  count: number;
}

export interface OptQuarterRow {
  quarterEnd: string;
  fy: number;
  quarter: number;
  code: string;
  received: number | null;
  approved: number | null;
  denied: number | null;
  pending: number | null;
}

/** Every quarter's OPT and STEM OPT I-765s (OPT_KINDS), oldest first. A withheld count is null. */
export const getOptQuarters = cache(async (): Promise<OptQuarterRow[]> => {
  const list = await rows<Record<string, unknown>>(
    `SELECT fy, quarter, quarter_end, code, all_received, all_approved, all_denied, all_pending
       FROM uscis_i765_categories WHERE code IN ('C03A', 'C03B', 'C03C') ORDER BY fy, quarter, code`,
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map((r) => ({
    quarterEnd: String(r.quarter_end),
    fy: Number(r.fy),
    quarter: Number(r.quarter),
    code: String(r.code),
    received: num(r.all_received),
    approved: num(r.all_approved),
    denied: num(r.all_denied),
    pending: num(r.all_pending),
  }));
});

export interface I765CategoryRow extends OptQuarterRow {
  /** USCIS's own words for the category. */
  description: string;
}

/** Every eligibility category's I-765s in the newest quarter loaded, most waiting first. A withheld count is null. */
export const getI765Categories = cache(async (): Promise<I765CategoryRow[]> => {
  const list = await rows<Record<string, unknown>>(
    `SELECT c.fy, c.quarter, c.quarter_end, c.code, c.description, c.all_received, c.all_approved, c.all_denied, c.all_pending
       FROM uscis_i765_categories c
       JOIN (SELECT fy, quarter FROM uscis_i765_categories ORDER BY fy DESC, quarter DESC LIMIT 1) h ON c.fy = h.fy AND c.quarter = h.quarter
      WHERE c.code <> 'ALL'
      ORDER BY c.all_pending DESC, c.code`,
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map((r) => ({
    quarterEnd: String(r.quarter_end),
    fy: Number(r.fy),
    quarter: Number(r.quarter),
    code: String(r.code),
    description: String(r.description),
    received: num(r.all_received),
    approved: num(r.all_approved),
    denied: num(r.all_denied),
    pending: num(r.all_pending),
  }));
});

/** Every quarter's pending I-765s by days waited, oldest first and shortest wait first. */
export const getPendingWorkPermitDays = cache(async (): Promise<PendingDaysRow[]> => {
  const list = await rows<Record<string, unknown>>(
    "SELECT fy, quarter, as_of, filing, scope, bucket, days_min, days_max, count FROM uscis_i765_pending_days ORDER BY fy, quarter, filing, scope, days_min",
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map((r) => ({
    asOf: String(r.as_of),
    fy: Number(r.fy),
    quarter: Number(r.quarter),
    filing: r.filing === "renewal" ? "renewal" : "initial",
    scope: r.scope === "c8" ? "c8" : "all",
    bucket: String(r.bucket),
    daysMin: Number(r.days_min),
    daysMax: num(r.days_max),
    count: Number(r.count),
  }));
});
