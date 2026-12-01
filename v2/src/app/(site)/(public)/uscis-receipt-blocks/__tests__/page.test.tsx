// @vitest-environment jsdom
/**
 * The receipt blocks page's "now" cards: receipts issued a day shows only once the census's runs cover a full week,
 * and names the week's last day and the forms with the most cases.
 */
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { IssuedRun } from "@/lib/uscisIssued";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/components/uscis/BlockSearch", () => ({ BlockSearch: () => null }));
vi.mock("@/components/uscis/BlockApprovalChart", () => ({ BlockApprovalChart: () => null }));
const getSampleIssued = vi.fn(async () => [] as IssuedRun[]);
const getSampleBlocks = vi.fn(async () => ({ as_of: "2026-11-29", groups: [] as string[], by_block: {} as Record<string, Record<string, number>> }));
const getBlockMixes = vi.fn(async () => ({}) as Record<string, Record<string, { grp: string; status: string; n: number }[]>>);
const getMixBlockTotals = vi.fn(async () => ({}) as Record<string, number>);
type DayMoves = { day: string; total: number; blocks: [string, number, [string, string, number][]][]; more: number } | null;
const getSampleDayMoves = vi.fn(async (): Promise<DayMoves> => null);
// Every test starts with no day's moves: a day left set by one test would add its blocks' links to the next (shuffled).
beforeEach(() => getSampleDayMoves.mockResolvedValue(null));
vi.mock("@/lib/db/uscisSample", () => ({
  getSampleMeta: async () => ({ as_of: "2026-11-29", cases: 52_000 }),
  getSampleBlocks,
  getSampleMonths: async () => null,
  getSampleReached: async () => ({
    as_of: "2026-11-29",
    forms: {
      "I-485": [
        { month: "2026-03", counted: 13371, decided: 0.51, low: 0.5, high: 0.52, approved: 0.44, approved_low: 0.43, approved_high: 0.45, closed: 0.07, waiting: 0.49 },
        { month: "2026-04", counted: 9000, decided: 0.34, low: 0.33, high: 0.35 },
      ],
      "I-130": [{ month: "2026-03", counted: 900, decided: 0.38, low: 0.35, high: 0.41 }],
    },
  }),
  getSampleIssued,
  getBlockMixes,
  getMixBlockTotals,
  getSampleDayMoves,
}));

const { default: UscisReceiptBlocksPage } = await import("../page");

const day = (d: number, byForm: Record<string, number>): IssuedRun => {
  const issued = Object.values(byForm).reduce((a, b) => a + b, 0);
  return { day: `2026-11-${d}`, block: "IOE09", issued, hours: 24, per_day: issued, by_form: byForm };
};

describe("/uscis-receipt-blocks: receipts issued a day", () => {
  beforeEach(() => getSampleIssued.mockReset());

  it("leaves the card out until a full week of runs exists", async () => {
    getSampleIssued.mockResolvedValue([day(28, { "I-765": 9_000 }), day(29, { "I-765": 9_000 })]);
    const { container } = render(await UscisReceiptBlocksPage());
    expect(container.textContent).not.toContain("Online receipts issued a day");
  });

  it("shows the week's rate, its last day and the top forms", async () => {
    getSampleIssued.mockResolvedValue(
      Array.from({ length: 7 }, (_, i) => day(23 + i, { "I-765": 9_000, "I-485": 4_000, "I-131": 2_000, "I-140": 1_000 })),
    );
    const { container } = render(await UscisReceiptBlocksPage());
    const text = container.textContent ?? "";
    expect(text).toContain("Online receipts issued a day");
    expect(text).toContain("16,000");
    expect(text).toContain("issued in the week to Nov 29, most for the I-765, I-485 and I-131.");
  });
});

describe("/uscis-receipt-blocks: which receipt month USCIS has reached", () => {
  it("names the newest half-decided month per form, its range and count, the month after, and a form with none is left out", async () => {
    const { container } = render(await UscisReceiptBlocksPage());
    const text = (container.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("Which receipt month USCIS has reached");
    expect(text).toContain("March 2026");
    expect(text).toContain("51% decided (50% to 52%), of 13,371 cases checked.");
    expect(text).toContain("April 2026: 34% decided, of 9,000.");
    expect(text).not.toContain("I-130, family petition");
    // The month table counts every case, decided or not: approved with its range, denied or closed, still waiting.
    expect(text).toContain("March 2026 13,371 44% (43% to 45%) 7% 49%");
  });
});

describe("/uscis-receipt-blocks: blocks with every number checked", () => {
  beforeEach(() => {
    getSampleIssued.mockReset();
    getSampleIssued.mockResolvedValue([]);
  });

  it("lists only the blocks the census walked whole, newest first, each linking to its card", async () => {
    getSampleBlocks.mockResolvedValue({
      as_of: "2026-11-29",
      groups: [],
      by_block: { IOE09376: { _walked_share: 1 }, IOE09377: { _walked_share: 1 }, IOE09360: { _walked_share: 0 } },
    });
    getBlockMixes.mockResolvedValue({
      IOE09376: { "I-765": [{ grp: "approved", status: "", n: 30 }, { grp: "waiting", status: "", n: 70 }] },
      IOE09377: {
        "I-765": [{ grp: "approved", status: "", n: 20 }, { grp: "waiting", status: "", n: 40 }],
        "I-485": [{ grp: "approved", status: "", n: 14 }, { grp: "waiting", status: "", n: 22 }, { grp: "denied", status: "", n: 4 }],
      },
    });
    const { container } = render(await UscisReceiptBlocksPage());
    expect(getBlockMixes).toHaveBeenCalledWith(["IOE09377", "IOE09376"]);
    const links = [...container.querySelectorAll('a[href^="/uscis-receipt-blocks/IOE"]')].map((a) => a.getAttribute("href"));
    expect(links).toEqual(["/uscis-receipt-blocks/IOE09377", "/uscis-receipt-blocks/IOE09376"]);
    expect(container.textContent).toContain("34% approved, 62% waiting");
    expect(container.textContent).not.toContain("IOE09360");
  });

  it("leaves the list out before any block is walked whole", async () => {
    getSampleBlocks.mockResolvedValue({ as_of: "2026-11-29", groups: [], by_block: { IOE09360: { _walked_share: 0.2 } } });
    const { container } = render(await UscisReceiptBlocksPage());
    expect(container.textContent).not.toContain("Blocks with every number checked");
  });
});

describe("/uscis-receipt-blocks: what the method says about the receipt numbers", () => {
  // Each block's list of checked numbers shows them since Nov 25 2026, so the method says so, in the Privacy Policy's
  // own words, and never that they aren't shown.
  it("says the numbers are listed on each block's page and kept out of search engines", async () => {
    const { container } = render(await UscisReceiptBlocksPage());
    const text = (container.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain(
      "on each receipt block's page, the receipt numbers we checked, with the last status we saw for each and the day we saw it. Those pages are kept out of search engines.",
    );
    expect(text).not.toMatch(/never shown here or shared/);
  });
});

describe("/uscis-receipt-blocks: paper filings' blocks (Nov 29 2026)", () => {
  beforeEach(() => {
    getSampleIssued.mockReset();
    getSampleIssued.mockResolvedValue([]);
    getSampleBlocks.mockResolvedValue({ as_of: "2026-11-29", groups: [], by_block: { IOE09360: { _walked_share: 0.2 } } });
  });

  it("lists each paper block with enough cases checked, by center and newest first, each linking to its page", async () => {
    getMixBlockTotals.mockResolvedValue({ EAC359021: 800, EAC359022: 900, LIN359000: 31, LIN359001: 29, IOE09360: 5000, SRC35304: 120 });
    const { container } = render(await UscisReceiptBlocksPage());
    const list = container.querySelector("#paper-blocks");
    const links = [...(list?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"));
    expect(links).toEqual([
      "/uscis-receipt-blocks/EAC359022",
      "/uscis-receipt-blocks/EAC359021",
      "/uscis-receipt-blocks/LIN359000",
      "/uscis-receipt-blocks/SRC35304",
    ]);
    expect(list?.textContent).toContain("Vermont Service Center, 900 cases checked");
  });

  it("leaves the section out when no paper block has enough cases, and when the read fails", async () => {
    getMixBlockTotals.mockResolvedValue({ LIN359001: 29 });
    const { container } = render(await UscisReceiptBlocksPage());
    expect(container.querySelector("#paper-blocks")).toBeNull();
    getMixBlockTotals.mockRejectedValue(new Error("down"));
    const again = render(await UscisReceiptBlocksPage());
    expect(again.container.querySelector("#paper-blocks")).toBeNull();
  });
});

describe("/uscis-receipt-blocks: what moved on the newest whole day", () => {
  it("names the day by its weekday, the total, and each block linked with what most of its cases moved to", async () => {
    getSampleDayMoves.mockResolvedValue({
      day: "2026-11-30",
      total: 9,
      blocks: [
        ["IOE09366", 3, [["approved", "Case Was Approved", 2], ["rfe", "Request for Evidence Was Sent", 1]]],
        ["EAC359021", 3, [["denied", "Case Was Denied", 3]]],
      ],
      more: 1,
    });
    const { container } = render(await UscisReceiptBlocksPage());
    const section = container.querySelector('section[aria-labelledby="moved-title"]');
    expect(section?.querySelector("h2")?.textContent).toBe("What moved on Monday, November 30");
    expect(section?.textContent).toContain("The sample saw 9 cases change status that day, in 3 blocks.");
    const links = [...(section?.querySelectorAll("#moved-blocks a") ?? [])];
    expect(links.map((a) => [a.getAttribute("href"), a.textContent])).toEqual([
      ["/uscis-receipt-blocks/IOE09366", "IOE09366 3 changed, 2 approved"],
      ["/uscis-receipt-blocks/EAC359021", "EAC359021 3 changed, 3 denied"],
    ]);
    expect(section?.textContent).toContain("The other 1 block had 3 changes between them.");
    expect(section?.querySelector("h3")?.textContent).toBe("Get this list each day");
  });

  it("names the 30 blocks with the most moves and counts the rest in one line", async () => {
    const blocks = Array.from({ length: 34 }, (_, i): [string, number, [string, string, number][]] => [
      `IOE093${String(i).padStart(2, "0")}`, 40 - i, [["approved", "Case Was Approved", 40 - i]],
    ]);
    getSampleDayMoves.mockResolvedValue({ day: "2026-11-30", total: blocks.reduce((n, b) => n + b[1], 0) + 5, blocks, more: 2 });
    const { container } = render(await UscisReceiptBlocksPage());
    const section = container.querySelector('section[aria-labelledby="moved-title"]');
    expect(section?.querySelectorAll("#moved-blocks > li")).toHaveLength(30);
    // 4 named past the 30th (10 + 9 + 8 + 7 = 34 moves) and 2 past the load's cap (5 moves): 6 blocks, 39 changes.
    expect(section?.textContent).toContain("The other 6 blocks had 39 changes between them.");
  });

  it("leaves the section out until the nightly load has written a day", async () => {
    getSampleDayMoves.mockResolvedValue(null);
    const { container } = render(await UscisReceiptBlocksPage());
    expect(container.querySelector('section[aria-labelledby="moved-title"]')).toBeNull();
  });
});

describe("/uscis-receipt-blocks: the questions people ask", () => {
  it("answers which receipts USCIS is on for I-485s in words, and gives the same text as FAQPage data", async () => {
    const { container } = render(await UscisReceiptBlocksPage());
    const text = container.textContent ?? "";
    expect(text).toContain("Questions people ask");
    expect(text).toContain("Which receipt numbers is USCIS processing now for I-485 cases?");
    const ld = [...container.querySelectorAll('script[type="application/ld+json"]')]
      .map((s) => JSON.parse(s.textContent ?? "{}"))
      .find((j) => j["@type"] === "FAQPage");
    expect(ld).toBeTruthy();
    const names = ld.mainEntity.map((q: { name: string }) => q.name);
    expect(names[0]).toBe("Which receipt numbers is USCIS processing now for I-485 cases?");
    for (const q of ld.mainEntity) expect(text).toContain(q.acceptedAnswer.text.slice(0, 60));
  });
});
