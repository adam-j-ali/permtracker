import { NextResponse } from "next/server";

import { stageFromSlug, stageMeta } from "@/components/rfi/stageMeta";
import { LISTABLE_STAGE_MAX, type StageCase } from "@/lib/db/rfi";
import type { CsvSpec } from "@/lib/lists/csv";
import { serveListPage } from "@/lib/lists/serveList";
import { readListAsk } from "@/lib/lists/serverList";
import { STAGE_CASES_SPEC, STAGE_EXITS_SPEC, stageCasesCsv, stageExitsCsv } from "@/lib/lists/stageList";
import { wholeStage } from "@/lib/lists/wholeLists";
import type { StageExit } from "@/lib/stageWait";

/**
 * The cases at one review stage, a page at a time: the ones waiting there now (`kind=waiting`, the default) or the
 * ones that left it since our record began (`kind=answered`), each with where its wait started.
 *
 * This is the data half of the stage browser: the static stage page seeds the table with the oldest rows, and from
 * the first search, sort, filter or page the browser asks here for that one page, sorted, searched and filtered
 * here (src/lib/lists/serverList.ts), at most 100 rows, counted against the reader's address
 * (src/lib/net/deepPaging.ts). Until Nov 29 2026 this answered the whole cohort in one request. The stage comes from
 * the same registry the pages are built from, so a slug that has no page cannot have a feed, and analyst review
 * (over the listable ceiling, split by filing month on `/perm-queue`) answers 400 with the reason.
 *
 * `format=csv` is a file of at most 1,000 rows (owner, Nov 29 2026): with the table's `sort`, the stage browser's
 * Download CSV in the reader's order and filters; without one, the page's own download links, in the list's order.
 * A capped file says so in its name.
 *
 * Cost: one index-bounded read per stage per hour per server copy, whatever the traffic. The read is
 * `case_status_stage (current_status, is_final, filing_date)`, the same one the page uses, so the count here and the
 * count on the page cannot come from different populations.
 */

const CACHE_HEADERS = { "Cache-Control": "public, s-maxage=21600, stale-while-revalidate=86400" };

function bad(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

/** Where a wait's start came from, in words a spreadsheet reader can use. */
const FROM_WORDS: Record<string, string> = { seen: "our daily check", denied: "DOL denial date", unknown: "" };

/** The page's own download links' columns, unchanged: the list's order, each row stamped with the sweep's day. */
function pageCasesCsv(slug: string, status: string, asOf: string | null): CsvSpec<StageCase> {
  return {
    filename: `perm-${slug}-${asOf ?? "cases"}.csv`,
    header: ["case_number", "filing_date", "employer", "job_title", "status", "waiting_since", "waiting_since_from", "as_of"],
    row: (r) => [r.caseNumber, r.filingDate, r.employer, r.jobTitle, status, r.startOn ?? null, FROM_WORDS[r.startSource ?? "unknown"] ?? "", asOf],
  };
}

function pageExitsCsv(slug: string, asOf: string | null): CsvSpec<StageExit> {
  return {
    filename: `perm-${slug}-answered-${asOf ?? "cases"}.csv`,
    header: ["case_number", "left_on", "moved_to", "waiting_since", "waiting_since_from", "days_at_stage", "filing_date", "employer", "job_title", "status_now", "as_of"],
    row: (r) => [r.caseNumber, r.leftOn, r.to, r.startOn, FROM_WORDS[r.startSource] ?? "", r.days, r.filingDate, r.employer, r.jobTitle, r.nowStatus, asOf],
  };
}

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const slug = (p.get("stage") ?? "").trim().toLowerCase();
  if (!slug || slug.length > 60 || !/^[a-z0-9-]+$/.test(slug)) return bad("stage must be a stage slug");
  const status = stageFromSlug(slug);
  if (!status) return bad("unknown stage", 404);
  const format = (p.get("format") ?? "json").trim().toLowerCase();
  if (format !== "json" && format !== "csv") return bad("format must be json or csv");
  const kind = (p.get("kind") ?? "waiting").trim().toLowerCase();
  if (kind !== "waiting" && kind !== "answered") return bad("kind must be waiting or answered");

  const read = await wholeStage(status);
  if (read.history.cases.length > LISTABLE_STAGE_MAX) {
    return bad("this stage is above the listable size, so it's split by filing month on /perm-queue", 400);
  }
  const { asOf } = read;
  const label = stageMeta(status).label;
  // With no sweep date (unread or stale) the answer isn't held at the edge: a blank as_of would stand for six hours.
  const headers = asOf ? CACHE_HEADERS : { "Cache-Control": "no-store" };
  // The page's own links name no sort: their file keeps the list's order and their columns.
  const pageFile = format === "csv" && p.get("sort") === null;
  const extra = { stage: slug, status, label, kind, asOf };

  if (kind === "answered") {
    const ask = readListAsk(p, STAGE_EXITS_SPEC, { sort: "left", desc: true, limit: 25 });
    return serveListPage(request, {
      list: "stage",
      ask: pageFile ? { ...ask, sort: "" } : ask,
      key: `stage:${status}:answered`,
      load: async () => read.history.exits,
      spec: STAGE_EXITS_SPEC,
      csv: pageFile ? pageExitsCsv(slug, asOf) : stageExitsCsv(slug, asOf),
      headers,
      extra,
    });
  }
  const ask = readListAsk(p, STAGE_CASES_SPEC, { sort: "days", desc: true, limit: 25 });
  return serveListPage(request, {
    list: "stage",
    ask: pageFile ? { ...ask, sort: "" } : ask,
    key: `stage:${status}:waiting`,
    load: async () => read.history.cases,
    spec: STAGE_CASES_SPEC,
    csv: pageFile ? pageCasesCsv(slug, status, asOf) : stageCasesCsv(slug, status, asOf),
    headers,
    extra,
  });
}
