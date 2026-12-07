import { beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { explain, isServed, missingFrom, modules, partsReading, readersOf, SHARED_EXCUSES, source, either } from "../../../../../test-utils/pageReads";

// These tests walk every public page's imports (test-utils/pageReads.ts): seconds of work that passed the 10 s
// limit twice on Dec 7 2026 with the Mac's load near 30. The rest of the suite keeps the strict limit.
vi.setConfig({ testTimeout: 30_000 });

/**
 * The guards on the bulletin revalidation route, and the two ways its lists can
 * rot without anything turning red: a new page that reads the bulletin and is
 * not listed (it shows last month's cutoffs for a day), and a family pattern
 * that matches no page (revalidatePath on it is a silent no-op).
 */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag: vi.fn() }));

const { POST } = await import("../route");
const { BULLETIN_PAGES, BULLETIN_PAGE_FAMILIES, BULLETIN_PARTS } = await import("../paths");

/** What reading the bulletin is: its two readers, or the archive's list of bulletins. */
const READS_BULLETIN = either(modules("lib/db/bulletin", "lib/db/bulletinLine"), source(/\bgetVisaBulletins\b/));

const SECRET = "test-secret-value";
const appDir = join(process.cwd(), "src", "app");

function post(secret: string | null = SECRET): Request {
  return new Request("https://permtracker.app/api/revalidate-bulletin", {
    method: "POST",
    headers: secret === null ? {} : { "x-revalidate-secret": secret },
  });
}

beforeEach(() => {
  revalidatePath.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-bulletin", () => {
  it("refuses no secret, a wrong secret, and an unconfigured secret", async () => {
    expect((await POST(post(null))).status).toBe(403);
    expect((await POST(post("wrong"))).status).toBe(403);
    delete process.env.REVALIDATE_SECRET;
    expect((await POST(post(null))).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("expires every listed page, and every family as pages", async () => {
    const res = await POST(post());
    expect(res.status).toBe(200);
    for (const p of BULLETIN_PAGES) expect(revalidatePath).toHaveBeenCalledWith(p);
    for (const f of BULLETIN_PAGE_FAMILIES) expect(revalidatePath).toHaveBeenCalledWith(f, "page");
    // And every article using a bulletin part, read from the articles: only articles beyond the lists.
    const extra = revalidatePath.mock.calls
      .filter((c) => c.length === 1 && !(BULLETIN_PAGES as readonly string[]).includes(c[0] as string))
      .map((c) => c[0] as string);
    expect(extra.length).toBeGreaterThan(0);
    for (const a of extra) expect(a).toMatch(/^\/(blog|guides|changelog)\//);
  });
});

describe("the lists match the pages that read the bulletin", () => {
  it("each family is the file path of a real page, route groups included", () => {
    // Next tags a page by its FILE path, so "/visa-bulletin/[month]" would
    // expire nothing. Checked against the tree, not against a copy of the rule.
    for (const f of BULLETIN_PAGE_FAMILIES) {
      expect(f).toMatch(/^\/\(/);
      expect(existsSync(join(appDir, f, "page.tsx")), `${f}/page.tsx`).toBe(true);
    }
  });

  it("covers every cached page and article that prints the bulletin, through anything it renders", () => {
    const EXCLUDED: Record<string, string> = {
      ...SHARED_EXCUSES,
      "/badge/[kind]": "its bulletin badges' canonical URLs are listed; the style variants self-heal in their own day",
      "/sitemaps/[name]": "its child that lists the month pages, /sitemaps/pages.xml, is listed; the others carry no bulletin date",
    };
    const readers = readersOf(READS_BULLETIN);
    // Control: the known readers must be found, or a changed import makes the
    // whole check pass over nothing.
    expect(readers.map((r) => r.route)).toEqual(expect.arrayContaining(["/visa-bulletin", "/visa-bulletin/[month]", "/embed/visa-bulletin"]));
    const missing = missingFrom(readers, {
      pages: BULLETIN_PAGES,
      families: BULLETIN_PAGE_FAMILIES,
      parts: BULLETIN_PARTS,
      excused: EXCLUDED,
    });
    expect(missing, `read the bulletin but are not expired when one lands:\n${explain(missing, READS_BULLETIN)}`).toEqual([]);
  });

  it("names exactly the article parts that print the bulletin", () => {
    expect([...BULLETIN_PARTS].sort()).toEqual(partsReading(READS_BULLETIN));
  });

  it("lists no path that no page serves", () => {
    const orphans = (BULLETIN_PAGES as readonly string[]).filter((p) => !isServed(p));
    expect(orphans, `listed with no page: ${orphans.join(", ")}`).toEqual([]);
  });

  it("lists every bulletin badge", async () => {
    const { BADGE_DEFS } = await import("@/lib/badge");
    const bulletinBadges = BADGE_DEFS.filter((d) => d.group === "Visa bulletin").map((d) => `/badge/${d.id}.svg`);
    expect(bulletinBadges.length).toBeGreaterThan(10);
    for (const b of [...bulletinBadges, "/badge/bulletins-held.svg"]) expect(BULLETIN_PAGES).toContain(b);
  });
});
