import { beforeEach, describe, expect, it, vi } from "vitest";
import { statSync } from "node:fs";
import { join } from "node:path";

import { explain, missingFrom, modules, notReaders, partsReading, readersOf, SHARED_EXCUSES } from "../../../../../test-utils/pageReads";

// These tests walk every public page's imports (test-utils/pageReads.ts): seconds of work that passed the 10 s
// limit twice on Dec 7 2026 with the Mac's load near 30. The rest of the suite keeps the strict limit.
vi.setConfig({ testTimeout: 30_000 });

/** The guards on the USCIS posted-times refresh, and its list held to the pages that read the posted figures. */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag: vi.fn() }));

const { POST } = await import("../route");
const { USCIS_TIMES_PAGES, USCIS_TIMES_PAGE_FAMILIES, USCIS_TIMES_PARTS } = await import("../paths");
const { postsUsing } = await import("@/lib/content");

const SECRET = "test-secret-value";
const appDir = join(process.cwd(), "src", "app");

const post = (secret: string | null = SECRET) =>
  new Request("https://permtracker.app/api/revalidate-uscis-times", {
    method: "POST",
    headers: secret === null ? {} : { "x-revalidate-secret": secret },
  });

const READS = modules("lib/db/uscisPosted");

beforeEach(() => {
  revalidatePath.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-uscis-times", () => {
  it("refuses no secret, a wrong secret, and an unconfigured secret", async () => {
    expect((await POST(post(null))).status).toBe(403);
    expect((await POST(post("wrong"))).status).toBe(403);
    delete process.env.REVALIDATE_SECRET;
    expect((await POST(post(null))).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("expires every listed page, and every family as pages", async () => {
    expect((await POST(post())).status).toBe(200);
    for (const p of USCIS_TIMES_PAGES) expect(revalidatePath).toHaveBeenCalledWith(p);
    for (const f of USCIS_TIMES_PAGE_FAMILIES) expect(revalidatePath).toHaveBeenCalledWith(f, "page");
    const articles = postsUsing(USCIS_TIMES_PARTS);
    expect(articles).toContain("/guides/how-long-does-an-h4-extension-take");
    for (const a of articles) expect(revalidatePath).toHaveBeenCalledWith(a);
    expect(revalidatePath).toHaveBeenCalledTimes(USCIS_TIMES_PAGES.length + articles.length + USCIS_TIMES_PAGE_FAMILIES.length);
  });

  it("each family is the file path of a real page, route groups included", () => {
    for (const f of USCIS_TIMES_PAGE_FAMILIES) {
      expect(statSync(join(appDir, f, "page.tsx")).isFile()).toBe(true);
      expect(f).toMatch(/\[[a-z]+\]/);
    }
  });

  it("lists every page that reads the posted figures, through anything it renders, and nothing else", () => {
    const readers = readersOf(READS);
    expect(readers.length).toBeGreaterThan(3);
    const EXCLUDED: Record<string, string> = {
      ...SHARED_EXCUSES,
      "/uscis-processing-times/[form]/[month]/share.png": "a social card per form and month, on an hour's window: it rebuilds within the hour",
    };
    const missing = missingFrom(readers, { pages: USCIS_TIMES_PAGES, families: USCIS_TIMES_PAGE_FAMILIES, parts: USCIS_TIMES_PARTS, excused: EXCLUDED });
    expect(missing, `read the posted figures but aren't expired when it changes:\n${explain(missing, READS)}`).toEqual([]);
    expect(notReaders(USCIS_TIMES_PAGES, READS), "listed but read none of it").toEqual([]);
  });

  it("names exactly the article parts that print them", () => {
    expect([...USCIS_TIMES_PARTS].sort()).toEqual(partsReading(READS));
  });
});
