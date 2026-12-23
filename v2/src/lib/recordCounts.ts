/**
 * The record this site is built on, as dated counts.
 *
 * Pure: takes the JSON documents the ingests already write into `perm_docs`
 * (plus the bulletin count) and returns figures with the date each one is
 * true for. Nothing here counts a table; every number is read from a doc the
 * ingest reconciled before writing, so a homepage render costs a handful of
 * point reads. The database half is `src/lib/db/recordCounts.ts`.
 *
 * A figure whose doc is missing or malformed is null and the strip leaves it
 * out, rather than printing a dash beside a date.
 */

import type { FigureTrend } from "@/components/data/FigureRow";

export interface RecordDocs {
  /** perm_docs['cases_meta']: the published PERM files. */
  casesMeta: string | null;
  /** perm_docs['live_remainder']: the live PERM cases not in those files. */
  liveRemainder: string | null;
  /** perm_docs['review_stages']: DOL's own scan of every pending PERM case by status (the RFI page's census). */
  reviewStages?: string | null;
  /** perm_docs['sweep_coverage']: when the pending sweep last finished. */
  sweepCoverage: string | null;
  /** DOL's older PERM files (FY2008 to FY2023, perm_docs['perm_history'] by `getPermHistory`): their decided cases. */
  permHistoryCases?: number | null;
  /** perm_docs['flag_disclosure_summary_pw'] and ['..._lca'], and the LCA's older files (['..._lca_history']). */
  pwSummary: string | null;
  lcaSummary: string | null;
  lcaHistorySummary: string | null;
  /** Bulletin archive: how many months, and the newest. */
  bulletinCount: number | null;
  bulletinLatest: string | null;
  /** perm_docs['uscis_sample']: the USCIS sample's newest load (as_of, cases). */
  uscisSample?: string | null;
  /** USCIS's employment-based I-485 inventory: its newest release and the applications it counts. */
  i485Inventory?: { asOf: string; total: number } | null;
  /** USCIS's I-485 counts by office: how many offices the newest quarter holds, and the quarter's end. */
  fieldOffices?: { offices: number; quarterEnd: string } | null;
  /** State's interview figures: how many consulates, and State's newest update. */
  consulates?: { posts: number; asOf: string | null } | null;
  /** People's reported green card timelines, each person once, and the Eastern day the list was built. */
  timelines?: { people: number; builtOn: string | null } | null;
}

export interface RecordFigure {
  /** Route the figure links to. */
  href: string;
  value: number;
  label: string;
  /** The date the value is true for, YYYY-MM-DD or YYYY-MM. */
  asOf: string;
  /**
   * What the date means: "through" for a file's last decision, "checked" for a sweep or the sample's load, "newest" for
   * the bulletin archive, "asOf" for the day an agency's own count is for, "updated" for a list we rebuild.
   */
  asOfKind: "through" | "checked" | "newest" | "asOf" | "updated";
  /** How the figure moved since an earlier one, when the page holds it. */
  trend?: FigureTrend;
}

function parse(json: string | null): Record<string, unknown> | null {
  if (!json) return null;
  try {
    const d = JSON.parse(json) as unknown;
    return d && typeof d === "object" ? (d as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// YYYY-MM or longer; the strip slices what it prints, so a full timestamp is fine.
const isDate = (v: unknown): v is string => typeof v === "string" && v.length >= 7 && /^\d{4}-\d{2}/.test(v);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** The figures in the order the strip prints them; each only when its doc supports it. */
export function deriveRecordCounts(docs: RecordDocs): RecordFigure[] {
  const out: RecordFigure[] = [];

  const meta = parse(docs.casesMeta);
  if (meta && isCount(meta.totalCases) && isDate(meta.lastDecisionDate)) {
    // The FY2008 to FY2023 files are counted with the newer ones, as the LCA's are and as /perm-cases counts them
    // (Dec 2 2026: the homepage printed 432,465 while that page printed 1,821,648); the date stays the newer files'.
    out.push({
      href: "/case-search",
      value: meta.totalCases + (isCount(docs.permHistoryCases) ? docs.permHistoryCases : 0),
      label: "PERM decisions in DOL's published files",
      asOf: meta.lastDecisionDate.slice(0, 10),
      asOfKind: "through",
    });
  }

  const live = parse(docs.liveRemainder);
  const sweep = parse(docs.sweepCoverage);
  const checked = sweep && isDate(sweep.finishedOn) ? sweep.finishedOn.slice(0, 10) : null;
  // Pending at DOL is one count everywhere: DOL's own scan of every pending status, the census the RFI page sums. The
  // live remainder leaves out a case DOL's file already lists as decided that is open again (an appeal or a
  // reconsideration), so it reads a little low; it stands in only while the census is missing.
  const census = parse(docs.reviewStages ?? null);
  const pending = census && isCount(census.pendingTotal) ? census.pendingTotal : live && isCount(live.pending) ? live.pending : null;
  if (pending !== null && checked) {
    out.push({
      href: "/perm-case-status",
      value: pending,
      label: "PERM cases pending at DOL",
      asOf: checked,
      asOfKind: "checked",
    });
  }

  const pw = parse(docs.pwSummary);
  if (pw && isCount(pw.rows) && isDate(pw.latestDecision)) {
    out.push({
      href: "/pwd-cases",
      value: pw.rows,
      label: "Prevailing wage determinations",
      asOf: pw.latestDecision.slice(0, 10),
      asOfKind: "through",
    });
  }

  const lca = parse(docs.lcaSummary);
  if (lca && isCount(lca.rows) && isDate(lca.latestDecision)) {
    // The FY2008 to FY2019 files are counted with the newer ones (src/lib/disclosureSummary.ts); the date stays the newer's.
    const older = parse(docs.lcaHistorySummary);
    out.push({
      href: "/lca-cases",
      value: lca.rows + (older && isCount(older.rows) ? older.rows : 0),
      label: "H-1B labor condition applications",
      asOf: lca.latestDecision.slice(0, 10),
      asOfKind: "through",
    });
  }

  if (isCount(docs.bulletinCount) && isDate(docs.bulletinLatest)) {
    out.push({
      href: "/visa-bulletin",
      value: docs.bulletinCount,
      label: "Monthly visa bulletins",
      asOf: docs.bulletinLatest.slice(0, 7),
      asOfKind: "newest",
    });
  }

  // The steps after PERM, in the road's order (Dec 2 2026).
  const sample = parse(docs.uscisSample ?? null);
  if (sample && isCount(sample.cases) && isDate(sample.as_of)) {
    out.push({
      href: "/uscis-receipt-blocks",
      value: sample.cases,
      label: "USCIS receipts checked in our daily sample",
      asOf: sample.as_of.slice(0, 10),
      asOfKind: "checked",
    });
  }
  const inv = docs.i485Inventory;
  if (inv && isCount(inv.total) && isDate(inv.asOf)) {
    out.push({
      href: "/tools/i485-queue-position",
      value: inv.total,
      // USCIS's list by country and category, a different report from the monthly total the home page leads with
      // (officialHeadlines.ts): one label on both read as one figure given twice.
      label: "Employment-based I-485s in USCIS's list by country and category",
      asOf: inv.asOf.slice(0, 10),
      asOfKind: "asOf",
    });
  }
  const fo = docs.fieldOffices;
  if (fo && isCount(fo.offices) && isDate(fo.quarterEnd)) {
    out.push({
      href: "/i485-by-field-office",
      value: fo.offices,
      label: "USCIS offices with I-485 counts",
      asOf: fo.quarterEnd.slice(0, 10),
      asOfKind: "through",
    });
  }
  const cons = docs.consulates;
  if (cons && isCount(cons.posts) && isDate(cons.asOf)) {
    out.push({
      href: "/consular-posts",
      value: cons.posts,
      label: "Consulates with State's interview figures",
      asOf: cons.asOf.slice(0, 10),
      asOfKind: "asOf",
    });
  }
  const tl = docs.timelines;
  if (tl && isCount(tl.people) && isDate(tl.builtOn)) {
    out.push({
      href: "/green-card-timelines",
      value: tl.people,
      label: "Green card timelines people reported",
      asOf: tl.builtOn.slice(0, 10),
      asOfKind: "updated",
    });
  }

  return out;
}
