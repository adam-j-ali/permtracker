import "server-only";

import { cache } from "react";

import { deriveRecordCounts, type RecordFigure } from "../recordCounts";
import { one, rows } from "./client";
import { softFail } from "@/lib/softRead";
import { getReportedCasesBuiltAt, getReportedOverview } from "./communityReports";
import { getI485Offices } from "./uscisQuarterly";
import { getPermHistory } from "./caseSearchReads";
import { easternDay } from "@convex/lib/time";

/**
 * The record this site is built on, read as five point reads.
 *
 * Every count comes from a document an ingest reconciled before writing
 * (`perm_docs`), never from a COUNT over a table: the homepage is an ISR page,
 * and a COUNT walks every row. The one live query is over `visa_bulletins`,
 * which holds one row per month.
 */
const KEYS = [
  "cases_meta",
  "live_remainder",
  "review_stages",
  "sweep_coverage",
  "flag_disclosure_summary_pw",
  "flag_disclosure_summary_lca",
  "flag_disclosure_summary_lca_history",
] as const;

/** The base documents every caller reads: DOL's files, the sweep and the bulletin archive. */
const readBase = cache(async () => {
  const [docs, bulletin] = await Promise.all([
    rows<{ key: string; json: string }>(
      `SELECT key, json FROM perm_docs WHERE key IN (${[...KEYS, "uscis_sample"].map(() => "?").join(", ")})`,
      [...KEYS, "uscis_sample"],
    ).catch(softFail("recordCounts.docs", [] as { key: string; json: string }[])),
    one<{ n: number | string; latest: string | null }>(
      "SELECT COUNT(*) AS n, MAX(bulletin_month) AS latest FROM visa_bulletins",
    ).catch(softFail("recordCounts.bulletins", null)),
  ]);
  const byKey = new Map(docs.map((d) => [d.key, String(d.json)]));
  return {
    byKey,
    docs: {
      casesMeta: byKey.get("cases_meta") ?? null,
      liveRemainder: byKey.get("live_remainder") ?? null,
      reviewStages: byKey.get("review_stages") ?? null,
      sweepCoverage: byKey.get("sweep_coverage") ?? null,
      pwSummary: byKey.get("flag_disclosure_summary_pw") ?? null,
      lcaSummary: byKey.get("flag_disclosure_summary_lca") ?? null,
      lcaHistorySummary: byKey.get("flag_disclosure_summary_lca_history") ?? null,
      bulletinCount: bulletin ? Number(bulletin.n) : null,
      bulletinLatest: bulletin?.latest ?? null,
    },
  };
});

/**
 * DOL's files and the bulletin, the five figures the PERM pages' headlines and the badges read. The newer PERM files
 * only: those pages say what the current files hold.
 */
export const getRecordCounts = cache(async (): Promise<RecordFigure[]> => deriveRecordCounts((await readBase()).docs));

/**
 * The whole ledger the homepage and About print (Dec 2 2026): every PERM file back to FY2008, then each step after
 * PERM, each read the way its own page reads it. Kept apart from `getRecordCounts` so the PERM pages don't read (and
 * refresh with) the USCIS, consulate and timeline data they never print.
 */
export const getRecordLedger = cache(async (): Promise<RecordFigure[]> => {
  const [base, inventory, offices, consulates, reported, builtAt, permHistory] = await Promise.all([
    readBase(),
    one<{ as_of: string | null; n: number | string }>(
      `SELECT as_of, coalesce(sum(count), 0) AS n FROM i485_inventory
        WHERE as_of = (SELECT max(as_of) FROM i485_inventory) GROUP BY as_of`,
    ).catch(softFail("recordCounts.i485Inventory", null)),
    getI485Offices().catch(softFail("recordCounts.i485Offices", null)),
    one<{ as_of: string | null; n: number | string }>(
      `SELECT as_of, COUNT(DISTINCT post_key) AS n FROM iv_scheduling
        WHERE as_of = (SELECT max(as_of) FROM iv_scheduling) GROUP BY as_of`,
    ).catch(softFail("recordCounts.consulates", null)),
    getReportedOverview().catch(softFail("recordCounts.reported", null)),
    getReportedCasesBuiltAt().catch(softFail("recordCounts.reportedBuiltAt", null)),
    getPermHistory().catch(softFail("recordCounts.permHistory", null)),
  ]);
  return deriveRecordCounts({
    ...base.docs,
    permHistoryCases: permHistory ? permHistory.years.reduce((n, y) => n + y.total, 0) : null,
    uscisSample: base.byKey.get("uscis_sample") ?? null,
    i485Inventory: inventory?.as_of ? { asOf: inventory.as_of, total: Number(inventory.n) || 0 } : null,
    fieldOffices: offices ? { offices: offices.offices.length, quarterEnd: offices.quarterEnd } : null,
    consulates: consulates?.as_of ? { posts: Number(consulates.n) || 0, asOf: consulates.as_of } : null,
    timelines: reported ? { people: reported.people, builtOn: builtAt ? easternDay(builtAt) : null } : null,
  });
});
