import { beforeEach, describe, expect, it, vi } from "vitest";
import { statSync } from "node:fs";
import { join } from "node:path";

import { explain, missingFrom, notReaders, readersOf, SHARED_EXCUSES, source } from "../../../../../test-utils/pageReads";

// These tests walk every public page's imports (test-utils/pageReads.ts): seconds of work that passed the 10 s
// limit twice on Dec 7 2026 with the Mac's load near 30. The rest of the suite keeps the strict limit.
vi.setConfig({ testTimeout: 30_000 });

/** The guards on the I-485 inventory refresh, and its list held to every page that prints the inventory. */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag: vi.fn() }));

const { POST } = await import("../route");
const { I485_PAGES, I485_PAGE_FAMILIES } = await import("../paths");

const SECRET = "test-secret-value";
const appDir = join(process.cwd(), "src", "app");
const READS_INVENTORY = source(/\bgetI485(?:Cells|Options|Trend|Change|Position)\b|\bgetLineSnapshot\b|\bgetLineCounts\b/);

const post = (secret: string | null = SECRET) =>
  new Request("https://permtracker.app/api/revalidate-i485", {
    method: "POST",
    headers: secret === null ? {} : { "x-revalidate-secret": secret },
  });


beforeEach(() => {
  revalidatePath.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-i485", () => {
  it("refuses a missing, wrong or unset secret and expires nothing", async () => {
    expect((await POST(post(null))).status).toBe(403);
    expect((await POST(post("wrong"))).status).toBe(403);
    delete process.env.REVALIDATE_SECRET;
    expect((await POST(post())).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("expires every listed page, and every family as pages", async () => {
    expect((await POST(post())).status).toBe(200);
    for (const p of I485_PAGES) expect(revalidatePath).toHaveBeenCalledWith(p);
    for (const f of I485_PAGE_FAMILIES) expect(revalidatePath).toHaveBeenCalledWith(f, "page");
    expect(revalidatePath).toHaveBeenCalledTimes(I485_PAGES.length + I485_PAGE_FAMILIES.length);
  });

  it("each family is the file path of a real page", () => {
    for (const f of I485_PAGE_FAMILIES) expect(statSync(join(appDir, f, "page.tsx")).isFile()).toBe(true);
  });

  it("lists every page and article that prints the inventory, through anything it renders, and nothing else", () => {
    const readers = readersOf(READS_INVENTORY);
    expect(readers.map((r) => r.route)).toEqual(expect.arrayContaining(["/tools/i485-queue-position", "/embed/i485-position"]));
    const missing = missingFrom(readers, { pages: I485_PAGES, families: I485_PAGE_FAMILIES, excused: SHARED_EXCUSES });
    expect(missing, `print the inventory but aren't expired when it changes:\n${explain(missing, READS_INVENTORY)}`).toEqual([]);
    expect(notReaders(I485_PAGES, READS_INVENTORY), "listed but print no inventory").toEqual([]);
  });
});
