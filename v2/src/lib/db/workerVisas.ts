import "server-only";

import { cache } from "react";

import { fiscalYearSpan } from "@convex/lib/months";

import { searchOn } from "@/lib/search/switch";

import { doc } from "./publicData";

/**
 * Which visa PERM workers held when DOL's decisions were made, by fiscal year. FY2024 on is counted by
 * scripts/build_entity_detail.py (perm_docs['perm_worker_visas']), the years before by
 * scripts/ingest_perm_history.py (perm_docs['perm_history_years']). No page scans the case tables.
 */

export interface VisaYear {
  fiscalYear: string;
  /** Every decision that year, the ones with no visa named among them. */
  total: number;
  h1b: number;
}

export interface WorkerVisas {
  /** Oldest first. */
  years: VisaYear[];
  newest: { fiscalYear: string; total: number; kinds: { label: string; n: number }[] };
  /** The first and last fiscal year counted from the published files since FY2024. */
  recent: [string, string];
}

/** Null until the newer builder has run; the years before appear once the history builder has. */
export const getWorkerVisas = cache(async (): Promise<WorkerVisas | null> => {
  const [now, older] = await Promise.all([
    doc<{ years: VisaYear[]; newest: WorkerVisas["newest"] }>("perm_worker_visas"),
    doc<{ years?: (Partial<VisaYear> & { total: number })[] }>("perm_history_years"),
  ]);
  if (!now?.years.length) return null;
  const before = (older?.years ?? []).flatMap((y) =>
    y.fiscalYear !== undefined && y.h1b !== undefined ? [{ fiscalYear: y.fiscalYear, total: y.total, h1b: y.h1b }] : [],
  );
  const years = [...before, ...now.years].sort((a, b) => a.fiscalYear.localeCompare(b.fiscalYear));
  return { years, newest: now.newest, recent: [now.years[0]!.fiscalYear, now.years.at(-1)!.fiscalYear] };
});

/**
 * The case search holding the cases a page's worker figures count, for a row to add its own country or visa to:
 * one employer's (its page slug) or one occupation's (its job code) PERM decisions in those fiscal years.
 */
export function workerCases(of: { employer: string } | { soc: string | null }, [from, to]: readonly [string, string]): string | undefined {
  if (!searchOn() || ("soc" in of && !of.soc)) return undefined;
  const days = { decided_from: fiscalYearSpan(Number(from)).from, decided_to: fiscalYearSpan(Number(to)).to };
  return `/case-search?${new URLSearchParams({ programs: "perm", ...(of as Record<string, string>), ...days })}`;
}

/** "FY2024 to FY2026", or the one year. */
export function fiscalSpan([from, to]: readonly [string, string]): string {
  return from === to ? `FY${from}` : `FY${from} to FY${to}`;
}
