import "server-only";

import { cache } from "react";

import type { AsylumMonth, FearRow } from "@/lib/uscisRecords";
import { beforeFirstLoad } from "./firstLoad";
import { rows } from "./client";

/**
 * USCIS's record files that pages chart (`scripts/ingest_uscis_quarterly.py --local`): the asylum offices' months and
 * fear screenings. Each is a few thousand rows that end on a fixed day, so one read takes the whole file. A file not
 * loaded yet answers empty; any other failed read throws, and each page names its own fallback (`softFail`).
 */

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export const getAsylumMonths = cache(async (): Promise<AsylumMonth[]> => {
  const list = await rows<Record<string, unknown>>(
    "SELECT office, month, received, completed, pending FROM uscis_asylum_office_months",
  ).catch(beforeFirstLoad<Record<string, unknown>[]>([]));
  return list.map((r) => ({
    office: String(r.office),
    month: String(r.month),
    received: num(r.received),
    completed: num(r.completed),
    pending: num(r.pending),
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
    established: num(r.established),
    notEstablished: num(r.not_established),
  }));
});
