import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { reviewStages } from "@/components/rfi/stageMeta";

import { explain, isServed, missingFrom, partsReading, readersOf, excusedFromSteps, SHARED_EXCUSES, source } from "../../../../../test-utils/pageReads";

// These tests walk every public page's imports (test-utils/pageReads.ts): seconds of work that passed the 10 s
// limit twice on Dec 7 2026 with the Mac's load near 30. The rest of the suite keeps the strict limit.
vi.setConfig({ testTimeout: 30_000 });

/**
 * The sweep's revalidation route: the secret, the literal paths, and the drift
 * guard that re-derives the list from every page reading a sweep-written figure.
 */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag: vi.fn() }));
const writeBoardDoc = vi.fn();
vi.mock("@/lib/db/board", () => ({ writeBoardDoc: () => writeBoardDoc() }));
const getFilingsByDay = vi.fn();
vi.mock("@/lib/db/filingsByDay", () => ({ getFilingsByDay: () => getFilingsByDay() }));
const wageDay = (day: string, waiting: number) => ({ day, filed: 5, waiting, fileOnly: 0, mismatch: 0 });

// @ts-expect-error a plain .mjs script module with no type declarations
const { alwaysNoindex, inFamily, pageFiles, routeOf } = await import("../../../../../scripts/lib_page_inputs.mjs");

const { POST } = await import("../route");
const { SWEEP_PAGES, SWEEP_PARTS, SWEEP_UNLISTED } = await import("../paths");

const SECRET = "test-secret-value";
const post = (secret: string | null = SECRET) =>
  new Request("https://permtracker.app/api/revalidate-sweep", {
    method: "POST",
    headers: secret === null ? {} : { "x-revalidate-secret": secret },
  });

beforeEach(() => {
  revalidatePath.mockReset();
  writeBoardDoc.mockReset().mockResolvedValue({ perm: null, pwd: null, computedAt: 1 });
  getFilingsByDay.mockReset().mockResolvedValue({
    programs: { pwd: { days: [wageDay("2026-08-03", 0), wageDay("2026-10-05", 2), wageDay("2026-10-06", 1), wageDay("2026-11-02", 5)] } },
  });
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-sweep", () => {
  it("refuses no secret, a wrong one, and an unconfigured one", async () => {
    expect((await POST(post(null))).status).toBe(403);
    expect((await POST(post("wrong"))).status).toBe(403);
    delete process.env.REVALIDATE_SECRET;
    expect((await POST(post(null))).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(writeBoardDoc).not.toHaveBeenCalled();
  });

  it("saves the board before it expires the pages that read it", async () => {
    const order: string[] = [];
    writeBoardDoc.mockImplementation(async () => void order.push("board"));
    revalidatePath.mockImplementation(() => void order.push("expire"));
    const body = await (await POST(post())).json();
    expect(body.board).toBe("saved");
    expect(order[0]).toBe("board");
  });

  it("says a failed save in its answer and still expires the pages", async () => {
    writeBoardDoc.mockRejectedValue(new Error("read-only token"));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const body = await (await POST(post())).json();
    expect(body.board).toBe("failed");
    expect(revalidatePath).toHaveBeenCalledTimes(body.revalidated);
    for (const p of SWEEP_PAGES) expect(revalidatePath).toHaveBeenCalledWith(p);
    expect(errors).toHaveBeenCalledWith("[revalidate-sweep] the board didn't save", expect.any(Error));
    errors.mockRestore();
  });

  it("expires every PERM review stage and sends its literal URL to the edge purge", async () => {
    const { paths } = (await (await POST(post())).json()) as { paths: string[] };
    const stages = paths.filter((p) => p.startsWith("/perm-rfi-audit/"));
    expect(stages.sort()).toEqual(reviewStages().map(({ slug }) => `/perm-rfi-audit/${slug}`).sort());
    for (const path of stages) expect(revalidatePath).toHaveBeenCalledWith(path);
  });

  it("expires each wage-request month with a request waiting, and carries on when the months can't be read", async () => {
    const months = async () => ((await (await POST(post())).json()) as { paths: string[] }).paths.filter((p) => p.startsWith("/pwd-cases/"));
    expect(await months()).toEqual(["/pwd-cases/2026-11", "/pwd-cases/2026-10"]);
    expect(revalidatePath).toHaveBeenCalledWith("/pwd-cases/2026-10");
    getFilingsByDay.mockRejectedValue(new Error("database down"));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await months()).toEqual([]);
    expect(revalidatePath).toHaveBeenCalledWith("/pwd-cases");
    errors.mockRestore();
  });

  it("expires every listed literal path on a valid call, and every article using a part", async () => {
    const res = await POST(post());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { revalidated: number; paths: string[]; unlisted: string[] };
    expect(revalidatePath).toHaveBeenCalledTimes(body.revalidated);
    for (const call of revalidatePath.mock.calls) expect(call).toHaveLength(1);
    for (const p of [...SWEEP_PAGES, ...SWEEP_UNLISTED]) expect(p).not.toContain("[");
    for (const p of [...SWEEP_PAGES, ...SWEEP_UNLISTED]) expect(revalidatePath).toHaveBeenCalledWith(p);
    // The articles go in `paths` beside the pages (IndexNow, Cloudflare's purge); the embeds and badges don't.
    const articles = body.paths.filter((p) => !(SWEEP_PAGES as readonly string[]).includes(p) && !p.startsWith("/pwd-cases/"));
    expect(articles).toContain("/guides/perm-vs-niw");
    for (const a of articles) expect(a).toMatch(/^\/(blog|guides|changelog)\//);
    expect(body.unlisted).toEqual(SWEEP_UNLISTED);
    for (const u of SWEEP_UNLISTED) expect(body.paths).not.toContain(u);
  });
});

describe("the list covers every cached page that reads a sweep-written figure", () => {
  /** Readers whose data only the sweep writes. */
  const READERS = [
    "getObservedDays",
    "getActivitySeries",
    "getChangeActivity",
    "getLiveCensus",
    // Our own daily check of where DOL is (lib/permLine.ts) and DOL's latest decided day (the board): a page
    // printing "by our check of <day>" must move when the check does.
    "getPermLine",
    "getPermBoard",
    "getSweepCoverage",
    "getReviewStages",
    "getDecisionPace",
    "getStageStats",
    "getEmployerStages",
    "getLiveBacklog",
    "getLiveMirrorSize",
    "getQueueAhead",
    "getPwdSummary",
    "getLcaSummary",
    "getSeasonalSummary",
    "getStragglerRates",
    "getPermDayQueue",
    "getPwdLine",
    "getPwdNowDocs",
    "getPermWaitTrend",
    // How many were filed each day, rewritten after each pass (scripts/build_filings_by_day.py).
    "getFilingsByDay",
  ];
  const EXCLUDED: Record<string, string> = {
    "/perm-queue/[month]":
      "a page a month; the months of the cases that moved are expired after every pass by /api/revalidate-changes",
    "/perm-queue/[month]/[day]": "a page a day; the filing days of the cases that moved are expired after every pass by /api/revalidate-changes",
    "/perm-case-status": "fully dynamic, so there is no cached copy to expire",
    "/perm-employers/[slug]":
      "a 30-day tail of ~100,000 pages; the ones whose figures moved are expired one by one by /api/revalidate-live-employers",
    "/perm-queue/[month]/share.png": "a card a month, expired with its month by /api/revalidate-changes",
    "/perm-updates/[day]": "a page a day; the days cases moved on are expired after every pass by /api/revalidate-changes",
    "/visa-bulletin/[month]":
      "reads the sweep only for the date its page carries (getDateSources); its figures are the bulletin's, expired with each bulletin",
  };

  const refresh = {
    pages: [...SWEEP_PAGES, ...SWEEP_UNLISTED],
    // The POST test above verifies every concrete URL in this family.
    families: ["/perm-rfi-audit/[stage]", "/pwd-cases/[month]"],
    parts: SWEEP_PARTS,
    excused: { ...SHARED_EXCUSES, ...excusedFromSteps("perm"), ...EXCLUDED },
  };

  const READS_SWEEP = source(new RegExp(`\\b(${READERS.join("|")})\\s*\\(`));

  it("has no page missing, through anything a page renders", () => {
    const readers = readersOf(READS_SWEEP);
    // Control: a walk that matched no reader would pass while proving nothing.
    expect(readers.map((r) => r.route)).toEqual(expect.arrayContaining(["/", "/perm-queue", "/embed/perm-queue"]));
    const missing = missingFrom(readers, refresh);
    expect(missing, `pages reading sweep figures but not expired by the sweep:\n${explain(missing, READS_SWEEP)}`).toEqual([]);
  });

  // A page's source line prints the date of each dataset it names (DataProvenance), and the sweep moves the four status
  // datasets' dates twice a day: /methodology kept a week's render and printed yesterday's date every morning, and the
  // morning page-date check failed on it (Dec 3 and 4 2026). Naming a sweep dataset is reading the sweep.
  const SWEEP_DATASETS = source(/datasets=\{\[[^\]]*["'](perm-case-status|pwd-status|lca-status|seasonal-status)["']/);

  it("has no page missing that prints a sweep dataset's date in its source line", () => {
    const readers = readersOf(SWEEP_DATASETS);
    // Control: /today and /methodology name perm-case-status in their source lines.
    expect(readers.map((r) => r.route)).toEqual(expect.arrayContaining(["/today", "/methodology"]));
    const missing = missingFrom(readers, refresh);
    expect(missing, `pages printing a sweep dataset's date but not expired by the sweep:\n${explain(missing, SWEEP_DATASETS)}`).toEqual([]);
  });

  it("names exactly the article parts that print the sweep's figures", () => {
    expect([...SWEEP_PARTS].sort()).toEqual(partsReading(READS_SWEEP));
  });

  it("lists no path that no page serves", () => {
    const orphans = [...SWEEP_PAGES, ...SWEEP_UNLISTED].filter((p) => !isServed(p));
    expect(orphans, `listed with no page: ${orphans.join(", ")}`).toEqual([]);
  });
});

describe("every page the sweep expires may be indexed", () => {
  // The server tells IndexNow about each page in the sweep's answer (scripts/indexnow_submit.py), and IndexNow is for
  // pages a search engine may index: a noindex page here spends the site's crawl quota on an answer of "excluded".
  it("renders from a page whose source never asks not to be indexed", () => {
    const pages = (pageFiles() as string[]).map((file) => ({ file, route: routeOf(file) as string }));
    expect(pages.length).toBeGreaterThan(30);
    const problems: string[] = [];
    for (const path of SWEEP_PAGES) {
      const exact = pages.filter((p) => p.route === path);
      const found = exact.length > 0 ? exact : pages.filter((p) => inFamily(path, p.route));
      if (found.length === 0) problems.push(`${path}: no page renders it`);
      for (const p of found) if (alwaysNoindex(readFileSync(p.file, "utf8"))) problems.push(`${path}: ${p.file} is noindex`);
    }
    expect(problems).toEqual([]);
  });
});
