import "server-only";

import { cache } from "react";

import { POSTED_DECIDED_LEFT_OUT, postedDecided, type PostedDecidedRow } from "@/lib/postedDecided";
import { getPostedFormHistory } from "./uscisPosted";
import { getSampleMonths } from "./uscisSample";

/** Postings before this can't stand for a month the rows cover (they start in January 2024). */
const HISTORY_FROM = "2023-10-01";

export interface PostedDecidedData {
  /** The day of the reading the shares come from. */
  asOf: string;
  rows: PostedDecidedRow[];
}

/** One form's rows, or null when it has none. A failed read throws. */
export const getPostedDecided = cache(async (form: string): Promise<PostedDecidedData | null> => {
  if (POSTED_DECIDED_LEFT_OUT.has(form)) return null;
  const [doc, points] = await Promise.all([getSampleMonths(), getPostedFormHistory(form, HISTORY_FROM)]);
  if (!doc) return null;
  const rows = postedDecided(doc, form, points);
  return rows.length > 0 ? { asOf: doc.as_of, rows } : null;
});
