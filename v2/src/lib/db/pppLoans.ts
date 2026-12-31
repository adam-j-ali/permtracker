import "server-only";

import { cache } from "react";

import { rows } from "@/lib/db/client";
import { textOrNull, blankableNumber } from "@convex/lib/readValues";

/**
 * SBA's Paycheck Protection Program loans matched to a PERM sponsor's page (scripts/ingest_ppp.py writes
 * `ppp_loans`): every loan from 2020 and 2021, as SBA released them, with the jobs the borrower reported then.
 */

export interface PppLoan {
  loan: string;
  name: string;
  city: string | null;
  state: string | null;
  approved: string | null;
  amount: number | null;
  forgiven: number | null;
  jobs: number | null;
  /** SBA's processing method: "PPP" for a first draw, "PPS" for a second. */
  draw: string | null;
}

type Row = Record<string, string | number | null>;

/** A sponsor page's loans, oldest first. [] for none or before the first load; any other failure throws. */
export const pppForSlug = cache(async (slug: string): Promise<PppLoan[]> => {
  try {
    const got = await rows<Row>(
      "SELECT loan, name, city, state, approved, amount, forgiven, jobs, draw FROM ppp_loans " +
        "WHERE employer_slug = ? ORDER BY approved, loan LIMIT 100",
      [slug],
    );
    return got.map((r) => ({
      loan: String(r.loan), name: String(r.name ?? ""), city: textOrNull(r.city), state: textOrNull(r.state), approved: textOrNull(r.approved),
      amount: blankableNumber(r.amount), forgiven: blankableNumber(r.forgiven), jobs: blankableNumber(r.jobs), draw: textOrNull(r.draw),
    }));
  } catch (e) {
    if (/no such table/i.test(String(e))) return [];
    throw e;
  }
});
