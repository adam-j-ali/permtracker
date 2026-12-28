import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * What the place-in-line page hands the browser, and how it's put together.
 *
 * The board draws each queue's newest cutoff, pace and backward steps, never its month-by-month history, and that
 * history was 0.76 MB of the priority date page's 1.61 MB (Nov 23 2026): every cell's every bulletin since 2005,
 * carried to a component that never reads it. The page is held under 1.5 MB of HTML (scripts/audit_page_markup.py).
 */

const sent = vi.hoisted(() => ({ board: null as unknown, answer: null as unknown, categories: null as unknown }));

const BULLETINS = Array.from({ length: 24 }, (_, i) => {
  const month = `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
  const cutoff = `01${["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][i % 12]}${String(13 + Math.floor(i / 12))}`;
  return {
    bulletinMonth: month,
    archivedAt: "2026-11-03T12:47:36Z",
    sourceUrl: "travel.state.gov",
    finalAction: { EB2: { india: cutoff, china: cutoff }, EB3: { india: cutoff } },
    datesForFiling: { EB2: { india: cutoff } },
  };
});

vi.mock("@/lib/db/publicData", () => ({
  getVisaBulletins: async () => BULLETINS,
  getVisaBulletinSeries: async () => BULLETINS,
  getI485Cells: async () => ({}),
  getI485Options: async () => [{ country: "India", categories: ["EB2", "EB3", "CRW"] }],
  getI485Trend: async () => [],
  getI485Releases: async () => [],
  getFreshness: async () => ({}),
  getI485Change: async () => null,
}));
vi.mock("@/lib/db/bulletinCheck", () => ({ getBulletinCheck: async () => null }));
vi.mock("@/lib/db/greenCardLine", () => ({ getLineSnapshot: async () => ({}) }));
vi.mock("@/lib/uscisChartsFetch", () => ({ getUscisCharts: async () => null }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/components/community/StepBothSources", () => ({ StepBothSources: () => null }));
vi.mock("@/components/consular/ConsularPauseNote", () => ({ ConsularPauseNote: () => null }));
vi.mock("@/components/tools/placeInLine/PlaceInLineAlert", () => ({ PlaceInLineAlert: () => null }));
vi.mock("@/components/policy/I485CountFollow", () => ({ I485CountFollow: () => null }));
vi.mock("@/components/tools/PriorityDateEstimator", () => ({ PriorityDateEstimator: () => null }));
vi.mock("@/components/tools/GreenCardLine", () => ({ GreenCardLine: () => null }));
vi.mock("@/components/tools/I485QueuePosition", () => ({ I485QueuePosition: () => null }));
vi.mock("@/components/tools/placeInLine/PlaceInLineAnswer", () => ({
  PlaceInLineAnswer: (props: unknown) => {
    sent.answer = props;
    return null;
  },
}));
vi.mock("@/components/tools/placeInLine/PlaceInLineContext", () => ({
  PlaceInLineForm: () => null,
  PlaceInLineProvider: (props: { categories: unknown; children: unknown }) => {
    sent.categories = props.categories;
    return props.children;
  },
}));
vi.mock("@/components/bulletin/BulletinBoard", () => ({
  BulletinBoard: (props: { board: unknown }) => {
    sent.board = props.board;
    return null;
  },
}));

const { default: PlaceInLinePage, metadata } = await import("../page");

describe("/tools/i485-queue-position, your place in the green card line", () => {
  it("sends the board its figures without any cell's month-by-month history", async () => {
    // Act
    renderToStaticMarkup(await PlaceInLinePage());
    // Assert
    const board = sent.board as { finalAction: object[]; datesForFiling: object[] } | null;
    expect(board).not.toBeNull();
    // Control: the fixture really has cells, so an empty board can't pass for a slim one.
    expect(board!.finalAction.length).toBeGreaterThan(2);
    for (const cell of [...board!.finalAction, ...board!.datesForFiling]) {
      expect(Object.keys(cell)).not.toContain("states");
      expect(Object.keys(cell)).toContain("pace");
    }
  });

  it("asks once at the top and answers there, each old page's part in its own marked section below", async () => {
    // Act
    const html = renderToStaticMarkup(await PlaceInLinePage());
    // Assert: the old addresses forward to these anchors, and the embeds frame these marks.
    const order = ["your-line", "bulletin", "people-ahead", "i485-ahead", "every-line"].map((id) => html.indexOf(`id="${id}"`));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain('data-embed="priority-date i485-position"');
    expect(html).toContain('data-embed="visa-bulletin"');
    expect(html).toMatch(/<h1[^>]*>Your place in the green card line<\/h1>/);
  });

  it("offers every bulletin line and the religious workers line USCIS's inventory alone carries", async () => {
    // Act
    renderToStaticMarkup(await PlaceInLinePage());
    // Assert
    expect(sent.categories).toEqual(["EB2", "EB3", "CRW"]);
    const answer = sent.answer as { pace: Record<string, unknown>; filingPace: Record<string, unknown> };
    expect(Object.keys(answer.pace).length).toBeGreaterThan(0);
  });

  it("is titled with the page's one name", () => {
    expect(metadata.title).toBe("Your Place in the Green Card Line");
    expect(metadata.alternates?.canonical).toBe("/tools/i485-queue-position");
  });
});
