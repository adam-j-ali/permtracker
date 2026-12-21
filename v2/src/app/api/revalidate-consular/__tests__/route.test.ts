import { beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { either, explain, isServed, missingFrom, modules, partsReading, readersOf, SHARED_EXCUSES, source } from "../../../../../test-utils/pageReads";

// These tests walk every public page's imports (test-utils/pageReads.ts): seconds of work that passed the 10 s
// limit twice on Dec 7 2026 with the Mac's load near 30. The rest of the suite keeps the strict limit.
vi.setConfig({ testTimeout: 30_000 });

/**
 * The consulate refresh route: its guards, and the two ways its lists can rot with nothing red:
 * a new page that reads State's scheduling table and isn't listed, and a family pattern that
 * matches no page (revalidatePath on it is a silent no-op).
 */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag: vi.fn() }));

const { POST } = await import("../route");
const { CONSULAR_PAGES, CONSULAR_PAGE_FAMILIES, CONSULAR_PARTS } = await import("../paths");

/** State's consular tables: the scheduling tool, the nonimmigrant issuances by post and the refusals by ground. */
const READS_CONSULAR = either(modules("lib/db/consularPosts", "lib/db/nivIssuances", "lib/db/visaRefusals"), source(/\bgetPlanReading\b/));

const SECRET = "test-secret-value";
const appDir = join(process.cwd(), "src", "app");

function post(secret: string | null = SECRET): Request {
  return new Request("https://permtracker.app/api/revalidate-consular", {
    method: "POST",
    headers: secret === null ? {} : { "x-revalidate-secret": secret },
  });
}

beforeEach(() => {
  revalidatePath.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-consular", () => {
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
    for (const p of CONSULAR_PAGES) expect(revalidatePath).toHaveBeenCalledWith(p);
    for (const f of CONSULAR_PAGE_FAMILIES) expect(revalidatePath).toHaveBeenCalledWith(f, "page");
    // And every article using a part that prints State's tables, read from the articles: exactly those. No article
    // draws one today (the road's step lengths live on the planner page, which is listed), so the list may be empty.
    const extra = revalidatePath.mock.calls
      .filter((c) => c.length === 1 && !(CONSULAR_PAGES as readonly string[]).includes(c[0] as string))
      .map((c) => c[0] as string);
    const { postsUsing } = await import("@/lib/content");
    const using = postsUsing(CONSULAR_PARTS).filter((p) => !(CONSULAR_PAGES as readonly string[]).includes(p));
    expect([...extra].sort()).toEqual([...using].sort());
    for (const a of extra) expect(a).toMatch(/^\/(blog|guides|changelog)\//);
  });
});

describe("the lists match the pages that read State's scheduling table", () => {
  it("each family is the file path of a real page, route groups included", () => {
    for (const f of CONSULAR_PAGE_FAMILIES) {
      expect(f).toMatch(/^\/\(/);
      expect(existsSync(join(appDir, f, "page.tsx")), `${f}/page.tsx`).toBe(true);
    }
  });

  it("covers every cached page and article that prints them, through anything it renders", () => {
    const readers = readersOf(READS_CONSULAR);
    expect(readers.map((r) => r.route)).toEqual(expect.arrayContaining(["/consular-posts", "/consular-posts/[post]", "/visa-refusals"]));
    const missing = missingFrom(readers, {
      pages: CONSULAR_PAGES,
      families: CONSULAR_PAGE_FAMILIES,
      parts: CONSULAR_PARTS,
      excused: SHARED_EXCUSES,
    });
    expect(missing, `read State's tables but aren't expired when one lands:\n${explain(missing, READS_CONSULAR)}`).toEqual([]);
  });

  it("names exactly the article parts that print them", () => {
    expect([...CONSULAR_PARTS].sort()).toEqual(partsReading(READS_CONSULAR));
  });

  it("lists no path that no page serves", () => {
    const orphans = (CONSULAR_PAGES as readonly string[]).filter((p) => !isServed(p));
    expect(orphans, `listed with no page: ${orphans.join(", ")}`).toEqual([]);
  });
});
