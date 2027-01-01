import "server-only";

import { cache } from "react";

import { rows } from "@/lib/db/client";
import { sectorMonths, sectorTotals, type WarnSectorMonths, type WarnSectorTotals } from "@/lib/warnIndustry";
import { beforeFirstLoad } from "./firstLoad";
import { doc } from "./publicData";
import { shiftMonth } from "@convex/lib/months";
import type { WarnMonth } from "@/lib/telegramRecords";
import type { WarnGroup } from "@/lib/warnPack";
import type { WarnFiled } from "@/lib/warnFiled";

/**
 * WARN notices, as the states publish them, matched to PERM sponsors by the
 * entity merge key. Forty-seven states and DC, each from the record its state
 * publishes (scripts/ingest_warn.py and scripts/warn_states.py name the sources).
 * A notice is one filing with the state's own numbers; nothing here is a
 * layoff count for a company.
 */

export interface WarnNotice {
  id: string;
  state: string;
  /** The day, or the month alone ("2026-10") where a state prints no day: New Jersey, Pennsylvania. */
  noticeDate: string;
  effectiveDate: string | null;
  company: string;
  kind: string | null;
  employees: number | null;
  county: string | null;
  industry: string | null;
  employerSlug: string | null;
  sourceUrl: string;
  /**
   * Where the notice applies, as the state printed it: an address where the
   * state gives one, a city where it gives that, null in Washington (whose
   * location is already `county`). Display only; it is what tells apart two
   * notices one company filed the same day for different sites.
   */
  site: string | null;
}

interface DbRow {
  id: string;
  state: string;
  notice_date: string;
  effective_date: string | null;
  company: string;
  kind: string | null;
  employees: number | string | null;
  county: string | null;
  industry: string | null;
  employer_slug: string | null;
  source_url: string;
  site: string | null;
}

const COLS = "id, state, notice_date, effective_date, company, kind, employees, county, industry, employer_slug, source_url, site";

function hydrate(r: DbRow): WarnNotice {
  const n = r.employees === null || r.employees === undefined ? null : Number(r.employees);
  return {
    id: r.id,
    state: r.state,
    noticeDate: r.notice_date,
    effectiveDate: r.effective_date ?? null,
    company: r.company,
    kind: r.kind ?? null,
    employees: n !== null && Number.isFinite(n) ? n : null,
    county: r.county ?? null,
    industry: r.industry ?? null,
    employerSlug: r.employer_slug ?? null,
    sourceUrl: r.source_url,
    site: r.site ?? null,
  };
}

/** More than any sponsor has filed (the most is 145), so a page's count is the record's own. */
const NOTICES_MAX = 500;

/**
 * Notices matched to one sponsor, newest first. Indexed on (employer_slug,
 * notice_date). A failed read throws rather than answering "no notices", for
 * the same reason as `debarmentsForSlug`: the employer pages keep a render for
 * up to 30 days.
 */
export const warnForSlug = cache(async (slug: string, limit = NOTICES_MAX): Promise<WarnNotice[]> => {
  const r = await rows<DbRow>(`SELECT ${COLS} FROM warn_notices WHERE employer_slug = ? ORDER BY notice_date DESC LIMIT ?`, [slug, limit]);
  return r.map(hydrate);
});

/** The PERM cases filed since each employer's notices (`@/lib/warnFiled`); null until the job has counted them. */
export const warnFiled = cache(async (): Promise<WarnFiled | null> => doc<WarnFiled>("warn_filed_since", { once: true }));

/**
 * One month's notices by state, or with no month the newest one that has begun. The bounds are months alone: a state
 * that prints no day is stored as "2026-10", which sorts before the month's first day.
 */
export async function warnMonth(asked: string | null, today: string): Promise<WarnMonth | null> {
  let month = asked;
  if (month === null) {
    const [newest] = await rows<{ day: string | null }>("SELECT MAX(notice_date) AS day FROM warn_notices WHERE notice_date <= ?", [today]);
    if (!newest?.day) return null;
    month = newest.day.slice(0, 7);
  }
  const r = await rows<{ state: string; notices: number | string; sponsors: number | string; workers: number | string; counted: number | string }>(
    `SELECT state, COUNT(*) AS notices, COUNT(employer_slug) AS sponsors, COALESCE(SUM(employees), 0) AS workers,
            COUNT(employees) AS counted
       FROM warn_notices WHERE notice_date >= ? AND notice_date < ? GROUP BY state`,
    [month, shiftMonth(month, 1)],
  );
  return {
    month,
    states: r.map((x) => ({ state: x.state, notices: Number(x.notices), sponsors: Number(x.sponsors), workers: Number(x.workers), counted: Number(x.counted) })),
  };
}

export interface WarnTotals {
  notices: number;
  matched: number;
  employees: number;
}

/**
 * What the table HOLDS, which is not what the page lists.
 *
 * The page shows the newest few hundred notices, so headline figures computed
 * from that slice would understate a multi-state record reaching back years:
 * a card reading "notices read: 400" over a table of thousands.
 * Three aggregates over a few thousand indexed rows cost nothing; a wrong
 * figure on a page whose whole claim is checkable facts costs the page.
 *
 * `employees` counts only notices matched to a sponsor, because the card that
 * carries it reads "employees in those notices" directly under the sponsor
 * count. Summing every state's notices there would answer a question nobody
 * asked with a number four times larger.
 */
export const warnTotals = cache(async (): Promise<WarnTotals> => {
  const r = await rows<{ notices: number; matched: number; employees: number }>(
    `SELECT COUNT(*) AS notices,
            COUNT(employer_slug) AS matched,
            COALESCE(SUM(CASE WHEN employer_slug IS NOT NULL THEN employees END), 0) AS employees
       FROM warn_notices`,
  ).catch(beforeFirstLoad<{ notices: number; matched: number; employees: number }[]>([]));
  const row = r[0];
  return {
    notices: Number(row?.notices ?? 0),
    matched: Number(row?.matched ?? 0),
    employees: Number(row?.employees ?? 0),
  };
});

/**
 * Every notice matched to a sponsor, newest first, for the layoffs table.
 *
 * Taking the newest 400 notices of every state and keeping the matched
 * ones would drop every matched notice older than the 400th filing anywhere.
 * The whole table is a few thousand rows, so reading the matched set outright
 * is a walk of the date index the page's six-hour window pays for four times
 * a day.
 */
export const matchedWarn = cache(async (limit = 2000): Promise<WarnNotice[]> => {
  const r = await rows<DbRow>(
    `SELECT ${COLS} FROM warn_notices WHERE employer_slug IS NOT NULL ORDER BY notice_date DESC, company LIMIT ?`,
    [Math.min(limit, 5000)],
  ).catch(beforeFirstLoad<DbRow[]>([]));
  return r.map(hydrate);
});

/**
 * Every notice that names an industry, by NAICS sector. Only some states print one, so the totals carry how many
 * notices and states they cover. The job that loads the notices stores them by month, industry and state, so a
 * build reads one document. Until it has, the totals are counted from the table and there's no month to pick.
 */
export const warnIndustries = cache(async (): Promise<WarnSectorTotals & { byMonth: WarnSectorMonths }> => {
  const held = await doc<{ rows: [string, string, string, number, number][] }>("warn_industry_months");
  if (held) {
    const list = held.rows.map(([month, industry, state, notices, workers]) => ({ month, industry, state, notices, workers }));
    return { ...sectorTotals(list), byMonth: sectorMonths(list) };
  }
  const r = await rows<{ industry: string; state: string; notices: number | string; workers: number | string }>(
    `SELECT industry, state, COUNT(*) AS notices, COALESCE(SUM(employees), 0) AS workers
       FROM warn_notices WHERE industry IS NOT NULL AND industry != '' GROUP BY industry, state`,
  ).catch(beforeFirstLoad<{ industry: string; state: string; notices: number; workers: number }[]>([]));
  const list = r.map((x) => ({ industry: x.industry, state: x.state, notices: Number(x.notices), workers: Number(x.workers) }));
  return { ...sectorTotals(list), byMonth: { names: [], months: [] } };
});

/**
 * Every sponsor-matched notice, counted by month, state and sponsor, for the layoffs drawings. Counted in the
 * database, so the drawings cover all of them while the page carries no row per notice.
 */
export const warnSponsorGroups = cache(async (): Promise<WarnGroup[]> => {
  const r = await rows<{ month: string; state: string; employer_slug: string; company: string; notices: number | string; employees: number | string }>(
    `SELECT substr(notice_date, 1, 7) AS month, state, employer_slug, company, COUNT(*) AS notices,
            COALESCE(SUM(employees), 0) AS employees
       FROM warn_notices WHERE employer_slug IS NOT NULL GROUP BY 1, 2, 3, 4`,
  ).catch(beforeFirstLoad<{ month: string; state: string; employer_slug: string; company: string; notices: number; employees: number }[]>([]));
  return r.map((x) => ({
    month: x.month,
    state: x.state,
    slug: x.employer_slug,
    company: x.company,
    notices: Number(x.notices),
    employees: Number(x.employees),
  }));
});
