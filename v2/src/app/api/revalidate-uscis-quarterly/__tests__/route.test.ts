import { beforeEach, describe, expect, it, vi } from "vitest";
import { statSync } from "node:fs";
import { join } from "node:path";

import { either, explain, isServed, missingFrom, modules, partsReading, readersOf, excusedFromSteps, SHARED_EXCUSES, source } from "../../../../../test-utils/pageReads";

// These tests walk every public page's imports (test-utils/pageReads.ts): seconds of work that passed the 10 s
// limit twice on Dec 7 2026 with the Mac's load near 30. The rest of the suite keeps the strict limit.
vi.setConfig({ testTimeout: 30_000 });

/** The guards on the USCIS quarterly refresh, and its lists held to every page and article that prints those figures. */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag: vi.fn() }));

const { POST } = await import("../route");
const { USCIS_QUARTERLY_PAGES, USCIS_QUARTERLY_PAGE_FAMILIES, USCIS_QUARTERLY_PARTS } = await import("../paths");

/** The tables the quarterly, I-140 and H-1B hub jobs write, by their readers. */
const READS = either(
  modules("lib/db/uscisQuarterly", "lib/db/uscisRfe", "lib/db/uscisI140", "lib/db/h1bRanks"),
  source(/\bgetI140Trends\b/),
);

const SECRET = "test-secret-value";
const appDir = join(process.cwd(), "src", "app");
const post = (secret: string | null = SECRET) =>
  new Request("https://permtracker.app/api/revalidate-uscis-quarterly", {
    method: "POST",
    headers: secret === null ? {} : { "x-revalidate-secret": secret },
  });

beforeEach(() => {
  revalidatePath.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-uscis-quarterly", () => {
  it("refuses no secret, a wrong secret, and an unconfigured secret, and expires nothing", async () => {
    expect((await POST(post(null))).status).toBe(403);
    expect((await POST(post("wrong"))).status).toBe(403);
    delete process.env.REVALIDATE_SECRET;
    expect((await POST(post())).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("expires every listed page, every family as pages, and every article using a part", async () => {
    const res = await POST(post());
    expect(res.status).toBe(200);
    const { revalidated } = (await res.json()) as { revalidated: number };
    for (const p of USCIS_QUARTERLY_PAGES) expect(revalidatePath).toHaveBeenCalledWith(p);
    for (const f of USCIS_QUARTERLY_PAGE_FAMILIES) expect(revalidatePath).toHaveBeenCalledWith(f, "page");
    expect(revalidatePath).toHaveBeenCalledTimes(revalidated + USCIS_QUARTERLY_PAGE_FAMILIES.length);
    const articles = revalidatePath.mock.calls
      .filter((c) => c.length === 1 && !(USCIS_QUARTERLY_PAGES as readonly string[]).includes(c[0] as string))
      .map((c) => c[0] as string);
    expect(articles).toContain("/blog/eb2-vs-eb3-by-the-numbers");
    for (const a of articles) expect(a).toMatch(/^\/(blog|guides|changelog)\//);
  });

  it("exports no GET", async () => {
    expect("GET" in (await import("../route"))).toBe(false);
  });
});

describe("the lists match the pages that print USCIS's quarterly figures", () => {
  it("each family is the file path of a real page, route groups included", () => {
    for (const f of USCIS_QUARTERLY_PAGE_FAMILIES) {
      expect(f).toMatch(/^\/\(/);
      expect(statSync(join(appDir, f, "page.tsx")).isFile(), `${f}/page.tsx`).toBe(true);
    }
  });

  it("covers every cached page and article that prints them, through anything it renders", () => {
    const readers = readersOf(READS);
    // Control: the pages the jobs were written for must be found, or the check passes over nothing.
    expect(readers.map((r) => r.route)).toEqual(
      expect.arrayContaining(["/i140-awaiting-visa", "/uscis-rfe-rates", "/tools/i140-calculator", "/tools/i140-trends", "/h1b-employers"]),
    );
    const EXCLUDED: Record<string, string> = {
      ...SHARED_EXCUSES,
      ...excusedFromSteps("i140", "i485"),
      "/uscis-processing-times/[form]/[month]/share.png":
        "a social card per form and month, on an hour's window: it rebuilds within the hour",
    };
    const missing = missingFrom(readers, {
      pages: USCIS_QUARTERLY_PAGES,
      families: USCIS_QUARTERLY_PAGE_FAMILIES,
      parts: USCIS_QUARTERLY_PARTS,
      excused: EXCLUDED,
    });
    expect(missing, `print USCIS's quarterly figures but aren't expired when a quarter lands:\n${explain(missing, READS)}`).toEqual([]);
  });

  it("names exactly the article parts that print them", () => {
    expect([...USCIS_QUARTERLY_PARTS].sort()).toEqual(partsReading(READS));
  });

  it("lists no path that no page serves", () => {
    const orphans = USCIS_QUARTERLY_PAGES.filter((p) => !isServed(p));
    expect(orphans, `listed with no page: ${orphans.join(", ")}`).toEqual([]);
  });
});
