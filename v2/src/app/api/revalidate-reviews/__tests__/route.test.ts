import { beforeEach, describe, expect, it, vi } from "vitest";

import { explain, missingFrom, notReaders, readersOf, SHARED_EXCUSES, source } from "../../../../../test-utils/pageReads";

// These tests walk every public page's imports (test-utils/pageReads.ts): seconds of work that passed the 10 s
// limit twice on Dec 7 2026 with the Mac's load near 30. The rest of the suite keeps the strict limit.
vi.setConfig({ testTimeout: 30_000 });

/**
 * The refresh route for the review pages: shut without the secret, both fixed paths on a valid call, and a list
 * that can't drift from the pages that read the reviews (a page left off would keep an approved review hidden, or
 * a declined one shown, for up to a day with nothing red anywhere).
 */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath }));

const { POST } = await import("../route");
const { REVIEW_PAGES } = await import("../paths");

const SECRET = "test-secret-value";
const post = (secret: string | null = SECRET) =>
  new Request("https://permtracker.app/api/revalidate-reviews", {
    method: "POST",
    headers: secret === null ? {} : { "x-revalidate-secret": secret },
  });

beforeEach(() => {
  revalidatePath.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-reviews", () => {
  it("refuses no secret, a wrong secret, and an unconfigured one", async () => {
    expect((await POST(post(null))).status).toBe(403);
    expect((await POST(post("wrong"))).status).toBe(403);
    delete process.env.REVALIDATE_SECRET;
    expect((await POST(post(null))).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refreshes each page that shows the reviews, by its literal path", async () => {
    expect((await POST(post())).status).toBe(200);
    expect(revalidatePath.mock.calls).toEqual(REVIEW_PAGES.map((p) => [p]));
  });
});

describe("the path list", () => {
  it("names every public page that reads the reviews, through anything it renders", () => {
    const READS = source(/\bgetSiteReviews\(/);
    const readers = readersOf(READS);
    expect(readers.map((r) => r.route)).toEqual(expect.arrayContaining(["/reviews"]));
    const missing = missingFrom(readers, { pages: REVIEW_PAGES, excused: SHARED_EXCUSES });
    expect(missing, `read the reviews but aren't refreshed when one is approved:\n${explain(missing, READS)}`).toEqual([]);
    expect(notReaders(REVIEW_PAGES, READS)).toEqual([]);
  });
});
