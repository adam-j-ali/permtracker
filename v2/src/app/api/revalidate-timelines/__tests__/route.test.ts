import { beforeEach, describe, expect, it, vi } from "vitest";

import { explain, missingFrom, notReaders, readersOf, SHARED_EXCUSES, source } from "../../../../../test-utils/pageReads";

// These tests walk every public page's imports (test-utils/pageReads.ts): seconds of work that passed the 10 s
// limit twice on Dec 7 2026 with the Mac's load near 30. The rest of the suite keeps the strict limit.
vi.setConfig({ testTimeout: 30_000 });

/**
 * The refresh route for the shared timelines: shut without the secret; the board's fixed pages on every valid
 * call; an office's own page only for a code the site's list holds; and a list of board pages that can't drift
 * from the pages that read the board (a page left off would keep an approved timeline out of its medians, or a
 * declined one in them, until the page's own window ended).
 */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath }));
const refreshPage = vi.fn();
vi.mock("@/lib/refreshPages", () => ({ refreshPage }));

const { POST } = await import("../route");
const { FIXED_PAGES, LIST_PAGES, TIMELINE_PAGES, MAX_OFFICES } = await import("../paths");

/** The merged list of reported cases and its summary (lib/db/communityReports, lib/db/reportedSummary). */
const READS_LIST = source(/\bgetReported\w+|\bget(?:Office|Post)ReportedCases\b|\breadUpdates\b/);
/** The shared timelines' board, read from Convex. */
const READS_BOARD = source(/api\.communityTimelines\.board\b/);

const SECRET = "test-secret-value";
const post = (body: unknown, secret: string | null = SECRET) =>
  new Request("https://permtracker.app/api/revalidate-timelines", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret === null ? {} : { "x-revalidate-secret": secret }) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  revalidatePath.mockReset();
  refreshPage.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-timelines", () => {
  it("refuses no secret, a wrong secret, and an unconfigured one", async () => {
    expect((await POST(post({ offices: [] }, null))).status).toBe(403);
    expect((await POST(post({ offices: [] }, "wrong"))).status).toBe(403);
    delete process.env.REVALIDATE_SECRET;
    expect((await POST(post({ offices: [] }, null))).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refreshes the board's pages, and the page of each office named by USCIS's code", async () => {
    const res = await POST(post({ offices: ["HAR", "HAR", "BOS"] }));
    expect(res.status).toBe(200);
    expect(revalidatePath.mock.calls.map((c) => c[0])).toEqual([
      ...FIXED_PAGES,
      "/i485-by-field-office/hartford-connecticut",
      "/i485-by-field-office/boston-massachusetts",
    ]);
  });

  it("keeps the pages to show only when the hourly build asks: what a person took down is gone at once", async () => {
    await POST(post({ offices: ["HAR"], built: true }));
    expect(refreshPage.mock.calls.map((c) => c[0])).toEqual([...FIXED_PAGES, "/i485-by-field-office/hartford-connecticut"]);
    expect(revalidatePath).not.toHaveBeenCalled();
    refreshPage.mockReset();
    for (const built of [undefined, false, "true", 1]) await POST(post({ offices: ["HAR"], built }));
    expect(refreshPage).not.toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledTimes(4 * (FIXED_PAGES.length + 1));
  });

  it("refreshes the page of a form named by its key, and no page for one it doesn't know", async () => {
    const res = await POST(post({ offices: [], forms: ["i751", "n400"] }));
    expect(revalidatePath.mock.calls.map((c) => c[0])).toEqual([...FIXED_PAGES, "/uscis-processing-times/i-751", "/uscis-processing-times/n-400"]);
    expect(((await res.json()) as { unknown: string[] }).unknown).toEqual([]);
    revalidatePath.mockReset();
    expect(((await (await POST(post({ offices: [], forms: ["../x"] }))).json()) as { unknown: string[] }).unknown).toEqual(["../x"]);
    expect(revalidatePath.mock.calls.map((c) => c[0])).toEqual([...FIXED_PAGES]);
  });

  it("refreshes a consulate's page once, whichever way it's spelled, and no page for one that has none", async () => {
    const res = await POST(post({ posts: ["kuwait", "kuwait-city", "mexico-city", "hyderabad", "atlantis"] }));
    expect(revalidatePath.mock.calls.map((c) => c[0])).toEqual([...FIXED_PAGES, "/consular-posts/kuwait-city", "/consular-posts/mexico-city", "/consular-posts/hyderabad"]);
    expect(((await res.json()) as { unknown: string[] }).unknown).toEqual(["atlantis"]);
  });

  it("refreshes the board alone when no office is named, or the body is empty", async () => {
    expect((await POST(post({}))).status).toBe(200);
    expect((await POST(post(""))).status).toBe(200);
    expect(revalidatePath.mock.calls.map((c) => c[0])).toEqual([...FIXED_PAGES, ...FIXED_PAGES]);
  });

  it("skips a code the office list doesn't hold, names it, and can't be aimed at another page", async () => {
    const res = await POST(post({ offices: ["ZZZ", "../admin"] }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { unknown: string[] }).unknown).toEqual(["ZZZ", "../admin"]);
    expect(revalidatePath.mock.calls.map((c) => c[0])).toEqual([...FIXED_PAGES]);
  });

  it.each([
    ["offices that aren't a list", { offices: "HAR" }],
    ["a code that isn't a string", { offices: [7] }],
    ["a code too long to be one", { offices: ["x".repeat(50)] }],
    ["forms that aren't a list", { forms: "i751" }],
    ["more offices than one decision can touch", { offices: Array.from({ length: MAX_OFFICES + 1 }, () => "HAR") }],
  ])("answers 400 to %s and refreshes nothing", async (_, body) => {
    expect((await POST(post(body))).status).toBe(400);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("the path list", () => {
  it("refreshes the pages that read the merged list of reported cases too", async () => {
    await POST(post({ offices: [] }));
    const called = revalidatePath.mock.calls.map((c) => c[0]);
    for (const page of [...LIST_PAGES, "/green-card-timelines"]) expect(called).toContain(page);
  });

  it("names every cached page and article that reads the merged list, through anything it renders", () => {
    const EXCLUDED: Record<string, string> = {
      ...SHARED_EXCUSES,
      "/i485-by-field-office/[office]": "each office's page is refreshed by its code, when its own figures move",
      "/consular-posts/[post]":
        "a consulate's page is refreshed by name when its own figures move (POST_PAGES); its every-consulate fallback for a thin post rides the page's own daily window, a day's lag on a six-month median (Nov 25 2026)",
      // The form page draws the summary for each form people report (FORM_STEPS in that page): the five are listed.
      "/uscis-processing-times/[form]": "its five forms' pages are listed by address (LIST_PAGES)",
      "/uscis-receipt-blocks/[block]":
        "thousands of blocks, and the page renews itself every hour, as often as the list is built",
      "/perm-by-the-numbers":
        "its one figure from the merged list (how many timelines people reported) rides the page's own 6-hour window: an hourly rebuild of the heaviest data page for a count that moves by a few a day costs more than it gives",
      "/uscis-service-centers/[center]":
        "the family is expired with the receipt sample's loads, several times a day (revalidate-uscis-sample), and its updates block prints the day it was counted",
      "/uscis-case-status/[form]": "its one figure from the updates, a median that moves by days a month, rides the page's own daily window",
      "/uscis-processing-times/[form]/[month]":
        "a month's page prints its form's figures, whose reported side rolls once a day: the family is expired with the posted times twice a day (revalidate-uscis-times)",
    };
    const readers = readersOf(READS_LIST);
    expect(readers.map((r) => r.route)).toEqual(expect.arrayContaining(["/green-card-timelines", "/uscis-processing-times/[form]"]));
    expect(readers.some((r) => r.kind === "article")).toBe(true);
    const missing = missingFrom(readers, { pages: FIXED_PAGES, excused: EXCLUDED });
    expect(missing, `read the merged list but aren't refreshed when it changes:\n${explain(missing, READS_LIST)}`).toEqual([]);
    // And every listed page really reads it.
    expect(notReaders(LIST_PAGES, READS_LIST)).toEqual([]);
  });

  it("names every public page that reads the board", () => {
    const readers = readersOf(READS_BOARD).map((r) => r.route);
    expect(readers.length).toBeGreaterThan(0);
    expect(missingFrom(readersOf(READS_BOARD), { pages: TIMELINE_PAGES, excused: SHARED_EXCUSES })).toEqual([]);
    expect(notReaders(TIMELINE_PAGES, READS_BOARD)).toEqual([]);
  });
});
