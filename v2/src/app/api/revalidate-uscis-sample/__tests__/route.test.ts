import { beforeEach, describe, expect, it, vi } from "vitest";
import { statSync } from "node:fs";
import { join } from "node:path";

import { either, explain, missingFrom, modules, notReaders, readersOf, source, excusedFromSteps, SHARED_EXCUSES } from "../../../../../test-utils/pageReads";

// These tests walk every public page's imports (test-utils/pageReads.ts): seconds of work that passed the 10 s
// limit twice on Dec 7 2026 with the Mac's load near 30. The rest of the suite keeps the strict limit.
vi.setConfig({ testTimeout: 30_000 });

/** The guards on the USCIS sample refresh, and its list held to the pages that read the sample. */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag: vi.fn() }));
const refreshPage = vi.fn();
vi.mock("@/lib/refreshPages", () => ({ refreshPage }));

const forgetDecisions = vi.fn();
vi.mock("@/lib/db/uscisDecisions", () => ({ forgetDecisions }));

const { POST } = await import("../route");
const { USCIS_SAMPLE_PAGES, USCIS_SAMPLE_PAGE_FAMILIES } = await import("../paths");

const SECRET = "test-secret-value";
const appDir = join(process.cwd(), "src", "app");

const post = (secret: string | null = SECRET) =>
  new Request("https://permtracker.app/api/revalidate-uscis-sample", {
    method: "POST",
    headers: secret === null ? {} : { "x-revalidate-secret": secret },
  });

// The documents in lib/db/uscisDecisions are written by the same load.
const READS = either(modules("lib/db/uscisSample"), source(/\bget(WeeklyWaits|OpenOdds|FiledMonths|FormPace|DailyMoves|TwoWeeks|MonthSoFar|FormDecisions)\b/));

beforeEach(() => {
  revalidatePath.mockReset();
  refreshPage.mockReset();
  forgetDecisions.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-uscis-sample", () => {
  it("refuses no secret, a wrong secret, and an unconfigured secret", async () => {
    expect((await POST(post(null))).status).toBe(403);
    expect((await POST(post("wrong"))).status).toBe(403);
    delete process.env.REVALIDATE_SECRET;
    expect((await POST(post(null))).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("expires every listed page, and every family as pages", async () => {
    expect((await POST(post())).status).toBe(200);
    for (const p of USCIS_SAMPLE_PAGES) expect(refreshPage).toHaveBeenCalledWith(p);
    for (const f of USCIS_SAMPLE_PAGE_FAMILIES) expect(refreshPage).toHaveBeenCalledWith(f, { file: true });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(refreshPage).toHaveBeenCalledTimes(USCIS_SAMPLE_PAGES.length + USCIS_SAMPLE_PAGE_FAMILIES.length);
    // The pages are drawn from the new documents, never from the ones this copy still holds.
    expect(forgetDecisions.mock.invocationCallOrder[0]!).toBeLessThan(refreshPage.mock.invocationCallOrder[0]!);
  });

  it("an asked block's load expires its own pages and nothing else, and refuses any other path", async () => {
    const narrow = (body: unknown) =>
      new Request("https://permtracker.app/api/revalidate-uscis-sample", {
        method: "POST",
        headers: { "x-revalidate-secret": SECRET, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const paths = ["/uscis-receipt-blocks", "/uscis-receipt-blocks/IOE86544", "/uscis-receipt-blocks/IOE86544/numbers"];
    expect((await POST(narrow({ paths }))).status).toBe(200);
    expect(revalidatePath.mock.calls).toEqual(paths.map((p) => [p]));
    revalidatePath.mockReset();
    for (const bad of [["/"], ["/uscis-receipt-blocks/NOTABLOCK"], ["/uscis-receipt-blocks/IOE86544/../.."], [], "x"]) {
      expect((await POST(narrow({ paths: bad }))).status).toBe(400);
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("each family is the file path of a real page, route groups included", () => {
    for (const f of USCIS_SAMPLE_PAGE_FAMILIES) {
      expect(statSync(join(appDir, f, "page.tsx")).isFile()).toBe(true);
      expect(f).toMatch(/\[[a-z]+\]/);
    }
  });

  it("lists every page that reads the sample, through anything it renders, and nothing else", () => {
    const readers = readersOf(READS);
    expect(readers.length).toBeGreaterThan(3);
    const EXCLUDED: Record<string, string> = {
      ...SHARED_EXCUSES,
      ...excusedFromSteps("i140", "i485"),
      "/uscis-processing-times/[form]/[month]/share.png": "a social card per form and month, on an hour's window: it rebuilds within the hour",
    };
    const missing = missingFrom(readers, { pages: USCIS_SAMPLE_PAGES, families: USCIS_SAMPLE_PAGE_FAMILIES, excused: EXCLUDED });
    expect(missing, `read the sample but aren't expired when it changes:\n${explain(missing, READS)}`).toEqual([]);
    expect(notReaders(USCIS_SAMPLE_PAGES, READS), "listed but read none of it").toEqual([]);
  });
});
