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
/** A form's month figure from counts by group; `drawn` is a month the sample drew from (its range is the share's ± 0.01). */
const fig = (c: Partial<Record<string, number>>, drawn: boolean) => {
  const counted = Object.values(c).reduce((a, b) => a + (b ?? 0), 0);
  const gr = (k: number) => ({ count: k, estimated: k, share: k / counted, low: drawn ? k / counted - 0.01 : k / counted, high: drawn ? k / counted + 0.01 : k / counted });
  return {
    counted, walked_cases: drawn ? 0 : counted, drawn_cases: drawn ? counted : 0, rest_unknown: false, rest_share: drawn ? 1 : null,
    groups: { approved: gr(c.approved ?? 0), denied: gr(c.denied ?? 0), withdrawn: gr(c.withdrawn ?? 0), closed: gr(c.closed ?? 0),
              revoked: gr(c.revoked ?? 0), rfe: gr(c.rfe ?? 0), waiting: gr(c.waiting ?? 0) },
  };
};
// The sample's months: November, January and February it read in full, December, March and April it drew from. The
// board's cards, bars, table and wait all read this one document.
const MONTHS = {
  as_of: "2026-11-29",
  groups: [],
  by_month: {
    "2025-11": { _whole: 1, "I-485": fig({ approved: 800, waiting: 200 }, false) },
    "2025-12": { _whole: 0, "I-485": fig({ approved: 70, waiting: 30 }, true) },
    "2026-01": { _whole: 1, "I-485": fig({ approved: 600, denied: 50, waiting: 350 }, false) },
    "2026-02": { _whole: 1, "I-485": fig({ approved: 700, withdrawn: 20, waiting: 480 }, false) },
    "2026-03": { _whole: 0, "I-485": fig({ approved: 5883, denied: 936, waiting: 6552 }, true), "I-130": fig({ approved: 342, waiting: 558 }, true) },
    "2026-04": { _whole: 0, "I-485": fig({ approved: 3060, waiting: 5940 }, true) },
  },
};
const getSampleMonths = vi.fn(async () => MONTHS as unknown);
// Every test starts with no day's moves: a day left set by one test would add its blocks' links to the next (shuffled).
beforeEach(() => {
  getSampleDayMoves.mockResolvedValue(null);
  getSampleMonths.mockResolvedValue(MONTHS);
});
vi.mock("@/lib/db/uscisSample", () => ({
  getSampleMeta: async () => ({ as_of: "2026-11-29", cases: 52_000 }),
  getSampleBlocks,
  getSampleMonths,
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
    expect(container.textContent).not.toContain("IOE receipts issued a day");
  });

  it("shows the week's rate, its last day and the top forms", async () => {
    getSampleIssued.mockResolvedValue(
      Array.from({ length: 7 }, (_, i) => day(23 + i, { "I-765": 9_000, "I-485": 4_000, "I-131": 2_000, "I-140": 1_000 })),
    );
    const { container } = render(await UscisReceiptBlocksPage());
    const text = container.textContent ?? "";
    expect(text).toContain("IOE receipts issued a day");
    expect(text).toContain("16,000");
    expect(text).toContain("issued in the week to Nov 29, most for the I-765, I-485 and I-131.");
  });
});

describe("/uscis-receipt-blocks: which receipt month USCIS has reached", () => {
  it("names the newest half-decided month per form, its range and count, the month after, and a form with none is left out", async () => {
    const { container } = render(await UscisReceiptBlocksPage());
    // What a phone repeats under a row's name is left out: rows are read as their columns.
    container.querySelectorAll("[data-folded]").forEach((e) => e.remove());
    const text = (container.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("Which receipt month USCIS has reached");
    expect(text).toContain("March 2026");
    expect(text).toContain("51% decided (50% to 52%), of 13,371 cases checked.");
    expect(text).toContain("April 2026: 34% decided, of 9,000.");
    expect(text).not.toContain("I-130, family petition");
    // The month table counts every case, decided or not: approved with its range, denied or closed, still waiting.
    expect(text).toContain("March 2026 13,371 44% (43% to 45%) 7% 49%");
    // A month read in full is a count: no range.
    expect(text).toContain("February 2026 1,200 58% 2% 40%");
  });

  it("leads with the answer under the title, in 25 words or fewer", async () => {
    const { container } = render(await UscisReceiptBlocksPage());
    const lede = container.querySelector("h1 + p")?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    expect(lede).toBe("USCIS has decided at least half the I-485s with IOE numbers filed through March 2026. Type your receipt to see how nearby numbers are moving.");
    expect(lede.split(" ").length).toBeLessThanOrEqual(25);
  });

  it("says the card's month was counted in full when every number in it was checked", async () => {
    getSampleMonths.mockResolvedValue({
      ...MONTHS,
      by_month: { "2026-02": { _whole: 1, "I-485": fig({ approved: 700, withdrawn: 20, waiting: 480 }, false) } },
    });
    const { container } = render(await UscisReceiptBlocksPage());
    expect(container.textContent).toContain("60% decided, of 1,200 cases, every one checked.");
  });

  it("leaves the cards, the months and the wait out when the months can't be read, and keeps the rest", async () => {
    getSampleMonths.mockRejectedValue(new Error("down"));
    const { container } = render(await UscisReceiptBlocksPage());
    const text = container.textContent ?? "";
    expect(text).not.toContain("Which receipt month USCIS has reached");
    expect(container.querySelector("#receipt-months")).toBeNull();
    expect(container.querySelector("#how-long")).toBeNull();
    expect(text).toContain("Type your receipt number to see how the cases numbered near yours are moving.");
    expect(text).toContain("Every block with cases");
  });
});

describe("/uscis-receipt-blocks: the board's receipt months and wait", () => {
  it("draws the months read in full as bars, each against the month before, the drawn months left as gaps", async () => {
    const { container } = render(await UscisReceiptBlocksPage());
    const section = container.querySelector("#receipt-months");
    expect(section?.querySelector("h2")?.textContent).toBe("Every receipt month");
    const text = (section?.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("the newest month USCIS has decided at least half of is Mar 2026");
    expect(text).toContain("Feb 2026: 1,200 filed, 480 still waiting, +20% on Jan 2026 (1,000)");
    expect(text).toContain("Only sampled, not counted in full");
    // Each counted month opens the form's own month page.
    const months = [...(section?.querySelectorAll('a[href^="/uscis-processing-times/i-485/"]') ?? [])].map((a) => a.getAttribute("href"));
    expect(months).toContain("/uscis-processing-times/i-485/2026-02");
    expect(months).not.toContain("/uscis-processing-times/i-485/2026-04");
  });

  it("gives each form's wait as the age of the month it has half decided, with USCIS's own times a link away", async () => {
    const { container } = render(await UscisReceiptBlocksPage());
    const section = container.querySelector("#how-long");
    const text = (section?.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("I-485, green card: half decided within");
    expect(text).toContain("7 to 8 months");
    expect(text).toContain("Filed in March 2026: 51% of 13,371 decided.");
    expect(section?.querySelector('a[href="/uscis-processing-times/i-485"]')).toBeTruthy();
  });

  it("names the board's parts in its section menu, each pointing at a part on the page", async () => {
    const { container } = render(await UscisReceiptBlocksPage());
    const nav = container.querySelector('nav[aria-label="On this page"]') ?? container.querySelector("nav");
    const targets = [...(nav?.querySelectorAll('a[href^="#"]') ?? [])].map((a) => a.getAttribute("href")!.slice(1));
    // The step layout's parts lead (right now, the pick: the receipt months), then the board's own.
    expect(targets).toEqual(expect.arrayContaining(["your-case", "right-now", "pick", "how-long"]));
    for (const id of targets) expect(container.querySelector(`#${id}`)).toBeTruthy();
    // The old addresses still land: where USCIS is now, inside right now; the receipt months, inside the pick.
    expect(container.querySelector("#right-now #where-now")).toBeTruthy();
    expect(container.querySelector("#pick #receipt-months")).toBeTruthy();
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

  it("draws the blocks walked whole one page at a time, and links every one of them from the list of all blocks", async () => {
    const blocks = Array.from({ length: 30 }, (_, i) => `IOE0937${String(i).padStart(2, "0")}`);
    getSampleBlocks.mockResolvedValue({
      as_of: "2026-11-29",
      groups: ["approved"],
      by_block: Object.fromEntries(blocks.map((b) => [b, { _walked_share: 1, "I-765": { counted: 5, groups: { approved: 5 } } }])),
    });
    getBlockMixes.mockResolvedValue(Object.fromEntries(blocks.map((b) => [b, { "I-765": [{ grp: "approved", status: "", n: 5 }] }])));
    const { container } = render(await UscisReceiptBlocksPage());
    expect(container.querySelectorAll("#whole-blocks-list > li")).toHaveLength(24);
    expect(container.querySelectorAll("#whole-blocks-list > li.max-sm\\:hidden")).toHaveLength(14);
    expect(container.querySelector('nav[aria-label="Pages of blocks with every number checked"]')).not.toBeNull();
    const listed = new Set([...container.querySelectorAll("#blocks a")].map((a) => a.getAttribute("href")));
    expect(blocks.filter((b) => !listed.has(`/uscis-receipt-blocks/${b}`))).toEqual([]);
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
  it("says the numbers are listed on each block's page and in the search, and kept out of search engines", async () => {
    const { container } = render(await UscisReceiptBlocksPage());
    const text = (container.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain(
      "on each receipt block's page and in our search, the receipt numbers we checked, with the last status we saw for each and the day we saw it. Those pages are kept out of search engines.",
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
    expect(section?.querySelector("h2")?.textContent).toBe("New in our sample on Monday, November 30");
    expect(section?.textContent).toContain("The sample found a new status on 9 cases that day, in 3 blocks.");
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

  it("says when the day was counted from the list's own time, and nothing for a list that carries none", async () => {
    const blocks = [["IOE09366", 3, [["approved", "Case Was Approved", 3]]]] as [string, number, [string, string, number][]][];
    getSampleDayMoves.mockResolvedValue({ day: "2026-11-28", total: 3, blocks, more: 0, counted_at: Date.parse("2026-11-29T12:01:00Z") });
    const { container } = render(await UscisReceiptBlocksPage());
    expect(container.querySelector("#moved-day")?.textContent).toContain("Counted 7:01 AM ET, Nov 29, once the day was whole.");
    // A list counted before the loader wrote its time says no time: a later load's time isn't the list's (Dec 1 2026).
    getSampleDayMoves.mockResolvedValue({ day: "2026-11-28", total: 3, blocks, more: 0 });
    const older = render(await UscisReceiptBlocksPage());
    expect(older.container.querySelector("#moved-day")?.textContent).not.toContain("Counted");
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
