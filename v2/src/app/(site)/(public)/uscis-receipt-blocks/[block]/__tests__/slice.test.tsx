/**
 * /uscis-receipt-blocks/<range> for a receipt range that isn't a block (Dec 16 2026): a 7-character range says how many
 * of its ten blocks were checked in full and offers to check the rest; a range inside a block is complete when its block
 * was walked, offers that block's check when it wasn't, and stays out of search with its links unfollowed.
 */
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  permanentRedirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/components/uscis/BlockSearch", () => ({ BlockSearch: () => null }));
vi.mock("@/components/uscis/BlockFollowAndCheck", () => ({
  BlockFollowAndCheck: ({ block, again }: { block: string; again?: boolean }) => <p>{`follow form ${again ? "again" : "check"} block ${block}`}</p>,
}));
vi.mock("@/components/uscis/SliceCheckRequest", () => ({
  SliceCheckRequest: ({ blocks }: { blocks: string[] }) => <p>check the rest: {blocks.join(" ")}</p>,
}));

type Mix = Record<string, { grp: string; status: string; n: number }[]>;
const getSliceBlockMixes = vi.fn(async (): Promise<{ as_of: string | null; byBlock: Record<string, Mix> }> => ({ as_of: null, byBlock: {} }));
const getSliceCases = vi.fn(async () => null as unknown);
const getSliceBlockFigures = vi.fn(async () => ({}) as Record<string, Record<string, number>>);
vi.mock("@/lib/db/uscisDecisions", () => ({ getTwoWeeks: async () => null }));
vi.mock("@/lib/db/uscisSample", () => ({
  getSampleMeta: async () => ({ as_of: "2026-12-16", cases: 52_000 }),
  getBlockMoves: async () => [],
  getBlockApprovalDays: async () => [],
  getSliceBlockMixes,
  getSliceCases,
  getSliceBlockFigures,
}));

const { default: Page, generateMetadata } = await import("../page");
const params = (block: string) => ({ params: Promise.resolve({ block }) });
const text = (el: HTMLElement) => el.textContent?.replace(/\s+/g, " ") ?? "";

const card = (approved: number, waiting: number): Mix => ({
  "I-485": [
    { grp: "approved", status: "", n: approved },
    { grp: "waiting", status: "Case Was Received", n: waiting },
  ],
});

describe("a range wider than a block", () => {
  beforeEach(() => {
    getSliceBlockMixes.mockResolvedValue({
      as_of: "2026-12-16",
      byBlock: { IOE00000: card(40, 10), IOE00001: card(30, 20), IOE00004: card(1, 9), IOE00008: card(0, 3) },
    });
    getSliceBlockFigures.mockResolvedValue({ IOE00000: { _walked_share: 1 }, IOE00001: { _checked: 100_000 }, IOE00004: { _walked_share: 0.01 } });
  });

  it("says how many of its ten blocks were checked in full, and offers to check the rest that hold cases", async () => {
    const { container } = render(await Page(params("IOE0000")));
    const t = text(container);
    expect(t).toContain("USCIS receipts starting IOE0000");
    expect(t).toContain("1,000,000 online receipt numbers that start IOE0000");
    expect(t).toContain("2 of 10 blocks checked in full, the rest a sample.");
    expect(t).toContain("check the rest: IOE00004 IOE00008");
    expect(t).toContain("Cases checked so far 113");
    expect(container.querySelector('a[href="/uscis-receipt-blocks/IOE0000/numbers"]')).not.toBeNull();
  });

  it("links each narrower block holding cases, marks the ones checked in full, and counts the empty ones", async () => {
    const { container } = render(await Page(params("IOE0000")));
    const steps = container.querySelector('[aria-labelledby="steps-title"]') as HTMLElement;
    const hrefs = [...steps.querySelectorAll("a[href^='/uscis-receipt-blocks/IOE0000']")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/uscis-receipt-blocks/IOE00000", "/uscis-receipt-blocks/IOE00001", "/uscis-receipt-blocks/IOE00004", "/uscis-receipt-blocks/IOE00008"]);
    expect(text(steps)).toContain("50 cases, checked in full");
    expect(text(steps)).toContain("The other 6 ranges hold no case we've checked.");
  });

  it("goes to search engines once it holds enough cases", async () => {
    expect((await generateMetadata(params("IOE0000"))).robots).toBeUndefined();
    getSliceBlockMixes.mockResolvedValue({ as_of: "2026-12-16", byBlock: { IOE00004: card(1, 9) } });
    expect((await generateMetadata(params("IOE0000"))).robots).toEqual({ index: false, follow: true });
  });
});

describe("a range inside a block", () => {
  beforeEach(() => {
    getSliceCases.mockResolvedValue({ byForm: card(6, 4), pieces: { IOE0000012: 7, IOE0000019: 3 }, byBlock: { IOE00000: 10 }, total: 10 });
  });

  it("is complete when its block was checked in full, and offers no check", async () => {
    getSliceBlockFigures.mockResolvedValue({ IOE00000: { _walked_share: 1 } });
    const { container } = render(await Page(params("IOE000001")));
    const t = text(container);
    expect(t).toContain("Every number in block IOE00000 was checked");
    expect(t).not.toContain("check block");
    expect(t).toContain("follow form");
    expect(container.querySelector('a[href="/uscis-receipt-blocks/IOE0000012"]')).not.toBeNull();
  });

  it("offers its block's check when that block wasn't walked", async () => {
    getSliceBlockFigures.mockResolvedValue({ IOE00000: { _walked_share: 0.02 } });
    const { container } = render(await Page(params("IOE000001")));
    expect(text(container)).toContain("Not every number in block IOE00000 has been checked yet");
    expect(text(container)).toContain("check block IOE00000");
  });

  it("stays out of search, its links unfollowed", async () => {
    expect((await generateMetadata(params("IOE000001"))).robots).toEqual({ index: false, follow: false });
  });
});

describe("the address", () => {
  it("opens a range typed with a masked ending, in lower case or with dashes", async () => {
    await expect(Page(params("IOE000001XXXX"))).rejects.toThrow("NEXT_REDIRECT /uscis-receipt-blocks/IOE000001");
    await expect(Page(params("ioe-0000"))).rejects.toThrow("NEXT_REDIRECT /uscis-receipt-blocks/IOE0000");
  });

  it("is a 404 for a name that's neither a block nor a range", async () => {
    await expect(Page(params("SRC35400"))).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(Page(params("IOE000"))).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
