/**
 * /uscis-receipt-blocks/<block> for a paper receipt's block (every receipt block has a page): the card from the
 * cases checked there, how its digits are read, the follow, and no estimate or check request it can't back yet.
 */
import { render, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Async server parts of their own: a test's synchronous render would wait on them for ever.
vi.mock("@/components/updates/UpdatesHere", () => ({ UpdatesHere: () => null }));
vi.mock("@/components/uscis/SilentUpdateLink", () => ({ SilentUpdateLink: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/components/uscis/BlockSearch", () => ({ BlockSearch: () => null }));
vi.mock("@/components/uscis/BlockApprovalChart", () => ({ BlockApprovalChart: () => <p>approval chart</p> }));
vi.mock("@/components/uscis/BlockFollowAndCheck", () => ({ BlockFollowAndCheck: () => <p>follow form, ask us to check</p> }));

type MixRows = Record<string, { grp: string; status: string; n: number }[]>;
const getBlockMix = vi.fn(async (): Promise<{ as_of: string; byForm: MixRows } | null> => null);
const getMixBlockTotals = vi.fn(async () => ({}) as Record<string, number>);
const getPaperBlockFigures = vi.fn(async (): Promise<Record<string, unknown> | null> => null);
const getHeldSampleBlocks = vi.fn(async () => ({ as_of: "2026-11-29", groups: [] as string[], by_block: {} as Record<string, unknown> }));
vi.mock("@/lib/db/uscisDecisions", () => ({ getTwoWeeks: async () => null }));
vi.mock("@/lib/db/uscisSample", () => ({
  getSampleMeta: async () => ({ as_of: "2026-11-29", cases: 52_000 }),
  getHeldSampleBlocks,
  getBlockFiguresFor: async () => ({}),
  getOnlineBlock: async () => undefined,
  getBlockMoves: async () => [],
  getSampleNext: async () => null,
  getBlockApprovalDays: async () => [],
  getBlockMix,
  getBlockMixes: async () => ({}),
  getMixBlockTotals,
  getEbSplit: async () => null,
  getPaperBlockFigures,
  getPetitionDays: async () => null,
}));

const { default: Page, generateMetadata } = await import("../page");
const params = (block: string) => ({ params: Promise.resolve({ block }) });

const PAPER: MixRows = {
  "I-485": [{ grp: "approved", status: "", n: 300 }, { grp: "waiting", status: "Case Was Received", n: 200 }],
  "I-765": [{ grp: "approved", status: "", n: 250 }, { grp: "waiting", status: "", n: 50 }],
};

describe("a paper receipt's block page", () => {
  beforeEach(() => {
    getBlockMix.mockResolvedValue({ as_of: "2026-11-29", byForm: PAPER });
    getMixBlockTotals.mockResolvedValue({ EAC359019: 40, EAC359021: 800, EAC359024: 90 });
    getPaperBlockFigures.mockResolvedValue(null);
  });

  it("draws the card from the cases checked, and says whose receipts they are and how the digits are read", async () => {
    const { container } = render(await Page(params("EAC359021")));
    const text = container.textContent?.replace(/\s+/g, " ") ?? "";
    expect(text).toContain("the 10,000 receipt numbers that start EAC359021");
    expect(text).toContain("They're Vermont Service Center receipts from fiscal year 2035.");
    expect(text).toContain("USCIS doesn't say what the digits in a service center number mean");
    expect(text).toContain("Every case's status in EAC359021");
    expect(text).toContain("Cases checked so far");
    expect(text).toContain("Across 2 forms, each case counted at its newest status.");
    expect(text).toContain("these are the cases found so far");
    expect(text).toContain("follow form");
    expect(text).not.toContain("We haven't checked any cases in this block yet");
    expect(container.querySelector('a[href="/uscis-receipt-blocks/EAC359021/numbers"]')).not.toBeNull();
  });

  it("shows the kit's estimate once its random draw reaches the block, and never the online blocks' chart", async () => {
    const zero = { count: 0, estimated: 0, share: 0, low: 0, high: 0.1 };
    getPaperBlockFigures.mockResolvedValue({
      _walked_share: 0,
      _draws: 400,
      "I-140": {
        counted: 120, walked_cases: 0, drawn_cases: 120, rest_unknown: false, rest_share: 1,
        groups: { approved: { count: 72, estimated: 72, share: 0.6, low: 0.51, high: 0.68 }, denied: zero, withdrawn: zero,
                  closed: zero, revoked: zero, rfe: zero, waiting: { count: 48, estimated: 48, share: 0.4, low: 0.32, high: 0.49 } },
      },
    });
    const { container } = render(await Page(params("EAC359021")));
    const text = container.textContent?.replace(/\s+/g, " ") ?? "";
    expect(text).toContain("cases approved");
    expect(text).toContain("60%");
    expect(text).not.toContain("approval chart");
    // Paper lockbox blocks are walked too (10,000 numbers each), so a paper page takes a check request.
    expect(text).toContain("ask us to check");
  });

  it("offers no estimate and no approval chart it can't back yet, and still takes a check request", async () => {
    const { container } = render(await Page(params("EAC359021")));
    const text = container.textContent ?? "";
    expect(text).toContain("ask us to check");
    expect(text).not.toContain("approval chart");
    expect(text).not.toContain("likely between");
    expect(text).not.toContain("an estimate with its margin");
  });

  it("points to the nearest paper blocks with cases in its own center and year", async () => {
    const { container } = render(await Page(params("EAC359021")));
    const hrefs = [...container.querySelectorAll('a[href^="/uscis-receipt-blocks/EAC"]')].map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/uscis-receipt-blocks/EAC359019");
    expect(hrefs).toContain("/uscis-receipt-blocks/EAC359024");
  });

  it("ends the block's answer with the lookup's box, before the blocks either side, its email follow said once", async () => {
    const { container } = render(await Page(params("EAC359021")));
    const boxes = container.querySelectorAll<HTMLElement>("[data-lookup-follow]");
    expect(boxes).toHaveLength(1);
    const box = boxes[0]!;
    expect(within(box).getByRole("heading", { name: "Keep up with this block" })).toBeInTheDocument();
    // The block's email follow sits in its answer above, so the box offers the road alone: one form per page.
    expect(box.querySelector("[data-choice=email]")).toBeNull();
    expect(within(container).getAllByText("follow form, ask us to check")).toHaveLength(1);
    // A block is many people's numbers: the road takes the reader's own receipt, so none is carried.
    expect(within(box).getByRole("heading", { name: "Keep your own receipt on your road" })).toBeInTheDocument();
    expect(within(box).getByRole("link", { name: "Save it to my road" })).toHaveAttribute("href", "/signup?side=waiting");
    const beside = container.querySelector("#near-title")!;
    expect(box.compareDocumentPosition(beside) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("draws no box for a block with no cases yet", async () => {
    getBlockMix.mockResolvedValue({ as_of: "2026-11-29", byForm: {} });
    const { container } = render(await Page(params("EAC269022")));
    expect(container.querySelector("[data-lookup-follow]")).toBeNull();
  });

  it("says a block with no cases yet has none, and still points to its neighbours", async () => {
    getBlockMix.mockResolvedValue({ as_of: "2026-11-29", byForm: {} });
    getMixBlockTotals.mockResolvedValue({ EAC269021: 12 });
    const { container } = render(await Page(params("EAC269022")));
    expect(container.textContent).toContain("We haven't checked any cases in this block yet");
    expect(container.querySelector('a[href="/uscis-receipt-blocks/EAC269021"]')).not.toBeNull();
  });

  it("is a 404 for a block of a fiscal year that hasn't started, unless the sample holds cases in it", async () => {
    getBlockMix.mockResolvedValue({ as_of: "2026-11-29", byForm: {} });
    await expect(Page(params("EAC359022"))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("goes to search engines only once enough of its cases are checked", async () => {
    expect((await generateMetadata(params("EAC359021"))).robots).toBeUndefined();
    getBlockMix.mockResolvedValue({ as_of: "2026-11-29", byForm: { "I-485": [{ grp: "approved", status: "", n: 29 }] } });
    expect((await generateMetadata(params("EAC359021"))).robots).toEqual({ index: false, follow: true });
  });

  it("is a 404 for a name that's neither a block nor a receipt range (EAC35902, ten lockbox blocks, is a range: slice.test.tsx)", async () => {
    await expect(Page(params("SRC35400"))).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("an online block's page", () => {
  it("keeps the check request beside the card", async () => {
    getBlockMix.mockResolvedValue({ as_of: "2026-11-29", byForm: PAPER });
    const { container } = render(await Page(params("IOE09366")));
    expect(container.textContent).toContain("ask us to check");
    expect(container.textContent).toContain("100,000 receipt numbers that start IOE09366");
  });
});
