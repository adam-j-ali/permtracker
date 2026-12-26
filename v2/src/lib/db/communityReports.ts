import "server-only";
import { cache } from "react";

import reported from "../../../scripts/data/reported_steps.json";
import { casesByKind, fromPostRow, fromRow, list, type PostReportedCase, type ReportedCase, type ReportKind } from "../reportedCases";
import { tableColumns } from "./tableColumns";
import { rows } from "./client";

type Row = Record<string, string | number | null>;

/**
 * Every case people reported for one USCIS office, merged across sources (`reported_cases`, built hourly by
 * scripts/build_reported_cases.py), newest transfer first. Each comes back with its exact dates, so only a `listed`
 * case does (scripts/lib_reported_steps.py listed): shown, no repeat, and nothing in it shared on this site, whose exact
 * dates the Privacy Policy says a list never shows. The figures count those. Before the first build the table isn't
 * there, which is the one answer read as "no cases"; any other failure throws, and the page names what it couldn't read.
 */
export const getOfficeReportedCases = cache(async (office: string): Promise<ReportedCase[]> => {
  let got: Row[];
  try {
    // A column the hourly build adds on its first run after a release: absent until then, never a failed page.
    const notice = (await tableColumns("reported_cases")).has("interview_scheduled") ? "interview_scheduled, " : "";
    got = await rows<Row>(
      "SELECT case_id, source_names, possible_dupes, category, chargeability, priority_date, priority_note, " +
        "i485_receipt, biometrics, transfer, i485_decision, i485_decided, card, visa_available, nonimmigrant_status, " +
        notice +
        "as_of FROM reported_cases WHERE office = ? AND shows = 1 AND listed = 1 " +
        // The office pages are about employment-based I-485s: a family case people reported there stays in the list.
        "AND (category IS NULL OR category <> 'Family') " +
        // A report whose basis is unclear (a family petition and an employment one both named, no category given) counts
        // in neither group's figures (scripts/lib_reported_summary.py case_basis), so the list leaves it out too.
        "AND (basis IS NULL OR basis <> 'unclear') " +
        "ORDER BY transfer IS NULL, transfer DESC, i485_receipt DESC, case_id",
      [office],
    );
  } catch (e) {
    if (/no such table/i.test(String(e))) return [];
    throw e;
  }
  return got.map(fromRow);
});

/**
 * Every case people reported at one consulate (`post`, its page's slug), newest interview first. The office list's rule
 * holds here too: only a `listed` case comes back with its dates, so a report made on a consulate's page here, which the
 * Privacy Policy says never shows singly, is left to the figures. The case's id orders the rows and goes no further.
 */
export const getPostReportedCases = cache(async (post: string): Promise<PostReportedCase[]> => {
  try {
    const got = await rows<Row>(
      "SELECT source_names, possible_dupes, category_code, priority_date, nvc_complete, consular_scheduled, " +
        "consular_interview, visa_issued, consular_outcome FROM reported_cases WHERE post = ? AND shows = 1 AND listed = 1 " +
        "ORDER BY consular_interview IS NULL, consular_interview DESC, nvc_complete DESC, case_id",
      [post],
    );
    return got.map((r) => fromPostRow(r, reported.categories));
  } catch (e) {
    if (/no such table/i.test(String(e))) return [];
    throw e;
  }
});

/** One finished step of one reported case, as its page's table prints it. */
export interface ReportedStepRow {
  step: string;
  days: number;
  started: string;
  finished: string;
  premium: "premium" | "regular" | null;
  category: string | null;
  /** The USCIS office or the consulate, when the report named one. */
  place: string | null;
}

/** The rows a page lists before it points to the master search for the rest. */
export const NEWEST_STEPS = 20;

/**
 * The newest finished steps people reported, of the steps asked for (`stepsOfForm`), a row each with its own dates and days (`reported_steps`,
 * scripts/lib_reported_steps.py, which holds `listed` cases alone: no timeline shared on this site is ever a row). A
 * page that isn't about family petitions leaves family cases out, as its figures do. `category` keeps one category.
 * Empty before the first build; any other failure throws.
 */
export async function getNewestReportedSteps(ids: readonly string[], { family = false, category }: { family?: boolean; category?: string } = {}): Promise<ReportedStepRow[]> {
  if (ids.length === 0) return [];
  let got: Row[];
  try {
    got = await rows<Row>(
      "SELECT step, days, started, finished, premium, category_code, office_name, post_name FROM reported_steps " +
        `WHERE step IN (${ids.map(() => "?").join(", ")}) ` +
        (family ? "" : "AND (kind IS NULL OR kind <> 'family') ") +
        (category ? "AND category_code = ? " : "") +
        `ORDER BY finished DESC, row_id LIMIT ${NEWEST_STEPS}`,
      category ? [...ids, category] : [...ids],
    );
  } catch (e) {
    if (/no such table/i.test(String(e))) return [];
    throw e;
  }
  const words = reported.categories as Readonly<Record<string, string>>;
  return got.map((r) => ({
    step: reported.steps.find((s) => s.id === r.step)?.label ?? String(r.step),
    days: Number(r.days),
    started: String(r.started),
    finished: String(r.finished),
    premium: r.premium === "premium" || r.premium === "regular" ? r.premium : null,
    category: r.category_code && r.category_code !== "unsaid" ? (words[String(r.category_code)] ?? null) : null,
    place: r.office_name ? String(r.office_name) : r.post_name ? String(r.post_name) : null,
  }));
}

/** The reported steps of one form, by id. */
export const stepsOfForm = (form: string): string[] => reported.steps.filter((s) => s.form === form).map((s) => s.id);

/**
 * When the reported-cases list was last built, epoch ms, or null before the first build. Read from the job's own record:
 * each finished build leaves one, and `ingest_runs_script` holds the time. The list's rows have no index on theirs, so
 * the newest of them opened all 26,000 for one time.
 */
export const getReportedCasesBuiltAt = cache(async (): Promise<number | null> => {
  try {
    const got = await rows<{ at: number | string | null }>(
      "SELECT MAX(finished_at) AS at FROM ingest_runs WHERE script = ? AND status = 'ok'",
      ["build_reported_cases.py"],
    );
    const at = Number(got[0]?.at);
    return Number.isFinite(at) && at > 0 ? at : null;
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
});

/**
 * Every I-140 people reported, merged across sources: the cases with an I-140 date or decision. A case that adds
 * nothing to a possible repeat, or that no shown source holds, never comes back. Empty before the first build.
 */
export interface ReportedOverview {
  /** Cases shown, each person once. */
  people: number;
  /** Of those, the ones more than one source reported. */
  inSeveral: number;
  /** Cases by the kind of place they were reported in; one in two kinds counts in each. */
  byKind: { kind: ReportKind; cases: number }[];
  /** Employment-based I-485s by USCIS office, the most reported first. */
  offices: { office: string; cases: number }[];
  i140s: number;
}

const SHOWN = "shows = 1 AND adds_nothing = 0";

/** The whole merged list at a glance, for the timelines page. Null before the first build. */
export const getReportedOverview = cache(async (): Promise<ReportedOverview | null> => {
  try {
    const [totals, sources, offices] = await Promise.all([
      rows<Row>(
        `SELECT count(*) AS people, sum(CASE WHEN json_array_length(source_names) > 1 THEN 1 ELSE 0 END) AS several, ` +
          `sum(CASE WHEN i140_decision IS NOT NULL OR i140_receipt IS NOT NULL THEN 1 ELSE 0 END) AS i140s ` +
          `FROM reported_cases WHERE ${SHOWN}`,
      ),
      rows<Row>(
        `SELECT source_names, count(*) AS cases FROM reported_cases WHERE ${SHOWN} GROUP BY source_names`,
      ),
      rows<Row>(
        `SELECT office, count(*) AS cases FROM reported_cases WHERE ${SHOWN} AND office IS NOT NULL ` +
          `AND (category IS NULL OR category <> 'Family') GROUP BY office ORDER BY cases DESC, office`,
      ),
    ]);
    const t = totals[0];
    return {
      people: Number(t?.people ?? 0),
      inSeveral: Number(t?.several ?? 0),
      i140s: Number(t?.i140s ?? 0),
      byKind: casesByKind(sources.map((r) => ({ sources: list(r.source_names), cases: Number(r.cases) }))),
      offices: offices.map((r) => ({ office: String(r.office), cases: Number(r.cases) })),
    };
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
});
