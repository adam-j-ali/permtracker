import { beforeEach, describe, expect, it, vi } from "vitest";

import { explain, isServed, missingFrom, modules, partsReading, readersOf, SHARED_EXCUSES } from "../../../../../test-utils/pageReads";

// These tests walk every public page's imports (test-utils/pageReads.ts): seconds of work that passed the 10 s
// limit twice on Dec 7 2026 with the Mac's load near 30. The rest of the suite keeps the strict limit.
vi.setConfig({ testTimeout: 30_000 });

/**
 * The guards on the DOL revalidation route, plus the drift guard that is the
 * real reason this file exists.
 *
 * The endpoint takes no input, so there is no traversal case to test the way
 * the employer endpoint has one. What CAN rot is the path list: it is a
 * hand-maintained enumeration of the pages that render DOL's snapshot, and the
 * failure mode when someone adds a page and forgets it is invisible. The new
 * page simply keeps serving a stale number for a day, with nothing red
 * anywhere. So the last test walks the app tree and re-derives the list.
 */

const revalidatePath = vi.fn();
const revalidateTag = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag }));

const { POST } = await import("../route");
const { DOL_PAGES, DOL_PARTS } = await import("../paths");

/** What reading DOL's snapshot is: anything used from the processing-times reader or the estimate built on it. */
const READS_DOL = modules("lib/db/processingTimes", "lib/db/estimate");

const SECRET = "test-secret-value";

function post(secret: string | null = SECRET): Request {
  return new Request("https://permtracker.app/api/revalidate-dol", {
    method: "POST",
    headers: secret === null ? {} : { "x-revalidate-secret": secret },
  });
}

beforeEach(() => {
  revalidatePath.mockReset();
  revalidateTag.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-dol", () => {
  it("refuses no secret, a wrong secret, and an unconfigured secret", async () => {
    expect((await POST(post(null))).status).toBe(403);
    expect((await POST(post("wrong"))).status).toBe(403);

    // The unconfigured case is the one that matters: an endpoint deployed
    // before its secret exists must be shut, not open. `!expected` has to be
    // part of the condition, because `undefined !== null` would otherwise let
    // a caller sending no header through on a box with no secret set.
    delete process.env.REVALIDATE_SECRET;
    expect((await POST(post(null))).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("expires every listed path on a valid call", async () => {
    const res = await POST(post());
    expect(res.status).toBe(200);
    const { revalidated, paths } = (await res.json()) as { revalidated: number; paths: string[] };
    expect(revalidated).toBe(paths.length);
    expect(paths.length).toBeGreaterThan(DOL_PAGES.length);
    expect(revalidatePath).toHaveBeenCalledTimes(paths.length);
    for (const p of DOL_PAGES) expect(revalidatePath).toHaveBeenCalledWith(p);
    // Paths only: freshness is read per request since Sep 27 2026, so no
    // cached data stands between a regenerated page and DOL's new stamp.
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("uses LITERAL paths, never the (route, 'page') pattern form", () => {
    // The pattern form would expire every page under a dynamic segment in one
    // call. That is the cost failure the employer endpoint was built to avoid,
    // and it is one careless argument away here too.
    for (const call of revalidatePath.mock.calls) expect(call).toHaveLength(1);
    for (const p of DOL_PAGES) {
      expect(p.startsWith("/")).toBe(true);
      expect(p).not.toContain("[");
    }
  });
});

describe("the path list has not drifted from the pages that read the snapshot", () => {
  /**
   * Pages that read the snapshot and are deliberately NOT in the list. Each
   * needs a reason, because "it is excluded" and "someone forgot it" look
   * identical from here.
   */
  const EXCLUDED: Record<string, string> = {
    ...SHARED_EXCUSES,
    "/perm-queue/[month]":
      "~39 generated pages on a 1h window; they self-heal, and expiring a whole generated tail in one call is the employer-page cost mistake",
    "/badge/[kind]":
      "its three literal URLs are in DOL_PAGES; a dynamic segment cannot be handed to revalidatePath",
    "/perm-rfi-audit/[stage]":
      "only reconsideration-appeals prints DOL's posted month, and that literal URL is in DOL_PAGES; a dynamic segment cannot be handed to revalidatePath",
  };

  it("covers every cached page and article that prints the snapshot, through anything it renders", () => {
    // The walk follows each page's components, the readers they call and the article parts it uses
    // (test-utils/pageReads.ts): a page that prints DOL's month through <DolNow /> or a board names no reader itself.
    const readers = readersOf(READS_DOL);
    // Control: the known readers must be found, or a changed import makes the check pass over nothing.
    expect(readers.map((r) => r.route)).toEqual(expect.arrayContaining(["/", "/perm-queue", "/embed/perm-queue"]));
    expect(readers.some((r) => r.kind === "article")).toBe(true);
    const missing = missingFrom(readers, { pages: DOL_PAGES, parts: DOL_PARTS, excused: EXCLUDED });
    expect(
      missing,
      `These pages render DOL's snapshot but are not in DOL_PAGES (nor an article using a DOL_PARTS part), so they will ` +
        `serve a stale figure for a full revalidate window after DOL moves. Add them, or add an EXCLUDED entry with ` +
        `the reason:\n${explain(missing, READS_DOL)}`,
    ).toEqual([]);
  });

  it("names exactly the article parts that print the snapshot", () => {
    expect([...DOL_PARTS].sort()).toEqual(partsReading(READS_DOL));
  });

  it("lists no path that no page actually serves", () => {
    // The mirror failure: a path left behind after a page is renamed or
    // deleted. `revalidatePath` on a route that does not exist is silent, so
    // nothing would ever surface it.
    const orphans = (DOL_PAGES as readonly string[]).filter((p) => !isServed(p));
    expect(orphans, `DOL_PAGES lists paths with no page: ${orphans.join(", ")}`).toEqual([]);
  });

  it("expires the articles that use a part, read from the articles", async () => {
    const res = await POST(post());
    const { paths } = (await res.json()) as { paths: string[] };
    expect(paths).toContain("/guides/perm-vs-niw");
    for (const p of paths.filter((x) => !(DOL_PAGES as readonly string[]).includes(x))) expect(p).toMatch(/^\/(blog|guides|changelog)\//);
  });
});

describe("every badge is revalidated when DOL republishes", () => {
  it("derives one /badge/<kind>.svg path for every kind", async () => {
    // DOL_PAGES spreads BADGE_KINDS rather than listing them, so this cannot
    // drift by construction. It is asserted anyway because the derivation is
    // the POINT: someone tidying the file back into a literal list would
    // reintroduce exactly the gap that shipped six unrevalidated badges, and
    // this is where they would find out.
    const { BADGE_KINDS } = await import("@/lib/badge");
    const { DOL_PAGES } = await import("../paths");

    expect(BADGE_KINDS.length, "no badge kinds found").toBeGreaterThan(10);

    const listed = (DOL_PAGES as readonly string[]).filter((p) => p.startsWith("/badge/"));
    const expected = BADGE_KINDS.map((k) => `/badge/${k}.svg`);
    expect(listed.sort()).toEqual(expected.sort());
  });
});
