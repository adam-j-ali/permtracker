import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The source line reads the freshness registry (an async server part); its own tests cover it.
vi.mock("@/components/updates/UpdatesHere", () => ({ UpdatesHere: () => null }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/lib/convexStatic", () => ({ queryStatic: vi.fn() }));
vi.mock("@/lib/db/uscisPosted", () => ({ getUscisPosted: vi.fn(async () => null) }));
vi.mock("@/lib/db/reportedSummary", () => ({ getStepChoices: vi.fn(async () => null), getReportedSummary: vi.fn(async () => null), getFamilySummary: vi.fn(async () => null), getStepPlaces: vi.fn(async () => null), howSoonHeld: vi.fn(async () => undefined) }));
vi.mock("@/lib/db/communityReports", () => ({ getReportedOverview: vi.fn(async () => null) }));
vi.mock("@/lib/db/uscisSample", () => ({ getSampleSteps: vi.fn(async () => null) }));

import { queryStatic } from "@/lib/convexStatic";
import { getSampleSteps } from "@/lib/db/uscisSample";
import { getFamilySummary, getReportedSummary } from "@/lib/db/reportedSummary";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import type { ReportedSummary, StepFigure } from "@/lib/reportedSummary";
import { BOARD_OPENS_AT, OFFICE_LIST_OPENS_AT, summarizeRfes, toBoardRow, whoIsWaiting, type TimelineRecord } from "@/lib/communityTimeline";
import Page from "../(site)/(public)/green-card-timelines/page";
import { htmlText } from "../../../test-utils/text-content";

/**
 * The public board page. What must hold: nothing that identifies a case
 * reaches the markup, the board stays shut below its threshold and says why,
 * every stage says whether it is DOL's record or self-reported, and a Convex
 * outage renders a sentence, not a crash.
 */

const rec = (i: number, over: Partial<TimelineRecord> = {}): TimelineRecord => ({
  public: true,
  updatedAt: Date.UTC(2026, 8, 1),
  permFiledOn: "2025-06-17",
  permCertifiedOn: "2026-04-02",
  permCertifiedSource: "disclosure",
  category: "eb3",
  country: "india",
  route: "adjustment",
  premium: true,
  i140FiledOn: "2026-04-10",
  i140ApprovedOn: `2026-04-${String(18 + (i % 5)).padStart(2, "0")}`,
  rfeForm: i === 0 ? "i140" : undefined,
  rfeReason: i === 0 ? "ability-to-pay" : undefined,
  rfeOutcome: i === 0 ? "approved" : undefined,
  ...over,
});

function boardOf(records: TimelineRecord[], opensAt = 25) {
  const shared = records.filter((r) => r.public);
  return {
    total: records.length,
    shared: shared.length,
    opensAt,
    open: shared.length >= opensAt,
    rfe: summarizeRfes(records),
    rows: shared.length >= opensAt ? shared.map(toBoardRow) : [],
    waiting: whoIsWaiting(records),
  };
}

async function html() {
  return renderToStaticMarkup(await Page());
}

beforeEach(() => {
  vi.mocked(queryStatic).mockReset();
  // The shared timelines alone, unless a test gives every source's figures.
  vi.mocked(getReportedSummary).mockReset().mockResolvedValue(null);
});

describe("/green-card-timelines", () => {
  it("shows how long each step takes from the receipts we watch, beside the reports, and how young that is", async () => {
    vi.mocked(queryStatic).mockResolvedValue(boardOf(Array.from({ length: 6 }, (_, i) => rec(i))) as never);
    expect(htmlText(await html())).not.toContain("from the receipts we watch");
    vi.mocked(getSampleSteps).mockResolvedValueOnce({
      as_of: "2026-12-20",
      since: "2026-11-25",
      days: 25,
      figures: [
        {
          form: "I-485", office: null, id: "received-biometrics", from: "received", to: "biometrics", reported: "i485-bio",
          entered: 300, reached: 200, skipped: 4, observedDays: 25, p25: 15, median: 21, medianLow: 19, medianHigh: 23, p75: null,
          curve: [],
        },
      ],
    });
    const text = htmlText(await html());
    expect(text).toContain("How long each step takes, from the receipts we watch");
    expect(text).toContain("Received to biometrics");
    expect(text).toContain("likely 19 to 23 days, from 300 cases we watched (4 more were decided without this step)");
    expect(text).toContain("measured over 25 days so far");
  });

  it("keeps the board shut below the threshold and says how many are shared", async () => {
    vi.mocked(queryStatic).mockResolvedValue(boardOf(Array.from({ length: 6 }, (_, i) => rec(i))) as never);
    const out = await html();
    expect(out).toContain("Opens at 25 shared timelines. 6 so far.");
    expect(out).not.toContain("<table");
  });

  it("counts the family timelines whose one interview covered both forms, only past the floor", async () => {
    const board = boardOf(Array.from({ length: 26 }, (_, i) => rec(i)));
    vi.mocked(queryStatic).mockResolvedValue({ ...board, coveredInterviews: 7 } as never);
    expect(htmlText(await html())).toContain("On 7 family-based timelines, one interview covered both the I-130 and the I-485.");
    vi.mocked(queryStatic).mockResolvedValue({ ...board, coveredInterviews: 2 } as never);
    expect(htmlText(await html())).not.toContain("one interview covered both");
  });

  it("says how many interviews saw a whole family", async () => {
    const board = boardOf(Array.from({ length: 26 }, (_, i) => rec(i)));
    vi.mocked(queryStatic).mockResolvedValue({ ...board, familyInterviews: { answered: 9, family: 4 } } as never);
    expect(htmlText(await html())).toContain("Of the 9 interviews whose timelines say who they were for, 4 saw a whole family at one appointment.");
    vi.mocked(queryStatic).mockResolvedValue({ ...board, familyInterviews: { answered: 4, family: 4 } } as never);
    expect(htmlText(await html())).not.toContain("saw a whole family");
  });

  it("opens with rows at the threshold and prints no exact PERM date", async () => {
    vi.mocked(queryStatic).mockResolvedValue(boardOf(Array.from({ length: 25 }, (_, i) => rec(i))) as never);
    const out = await html();
    expect(out).toContain("<table");
    expect(out).not.toContain("2025-06-17");
    expect(out).not.toContain("2026-04-02");
    expect(out).not.toMatch(/G-\d{3}-\d{5}/);
  });

  it("gives USCIS's own work permit and advance parole times beside the reports", async () => {
    vi.mocked(queryStatic).mockResolvedValue(boardOf(Array.from({ length: 6 }, (_, i) => rec(i))) as never);
    vi.mocked(getUscisPosted).mockResolvedValueOnce({
      published: "2026-10-19",
      postings: ["2026-10-19"],
      series: [],
      longestGapDays: 34,
      project: "x",
      newest: [
        { form: "I-765", subtype: "147-C9", office: "NBC", posted: 12, postedText: null, requestDate: null, label: "Based on a pending I-485 adjustment application [(c)(9)]", officeLabel: "National Benefits Center" },
        { form: "I-131", subtype: "141B-OTH", office: "SCD", posted: 26.5, postedText: null, requestDate: null, label: "Advance parole", officeLabel: "Service Center Operations (SCOPS)" },
      ],
    });
    // The text as read: a form name sits in its own unbreakable span (keepWhole), so the tags come out first.
    const out = (await html()).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
    expect(out).toContain("USCIS&#x27;s own posted times, as of its October 19, 2026 posting: 12 months for a work permit based on a pending I-485, at the National Benefits Center, and 26.5 months for advance parole.");
  });

  it("works out no figure from the shared timelines: without the summary it says the figures can't be read", async () => {
    // D7 (Nov 25 2026): every step's figure is the hourly build's summary, which counts these timelines too.
    vi.mocked(queryStatic).mockResolvedValue(boardOf(Array.from({ length: 6 }, (_, i) => rec(i))) as never);
    const out = await html();
    expect(out).toContain("The step figures can&#x27;t be read right now.");
    expect(out).not.toContain("Median");
    // The shared timelines' own list and RFE reasons still show.
    expect(out).toContain("Timelines shared here");
  });

  it("shows who's waiting where once the board opens, and keeps it shut below", async () => {
    vi.mocked(queryStatic).mockResolvedValue(boardOf(Array.from({ length: 25 }, (_, i) => rec(i))) as never);
    expect(await html()).not.toContain("Opens at 25 timelines, like the board.");
    vi.mocked(queryStatic).mockResolvedValue(boardOf(Array.from({ length: 6 }, (_, i) => rec(i))) as never);
    expect(await html()).toContain("Opens at 25 timelines, like the board. 6 so far.");
  });

  it("renders against a backend older than the who's-waiting field", async () => {
    // Deploy skew: the page can reach a Convex deployment that sends no `waiting`.
    const { waiting: _w, ...older } = boardOf(Array.from({ length: 25 }, (_, i) => rec(i)));
    void _w;
    vi.mocked(queryStatic).mockResolvedValue(older as never);
    const out = await html();
    expect(out).toContain("<table");
    expect(out).toContain("Who&#x27;s waiting, and where");
  });

  it("links each office whose own list is open, and names a row's office when the backend sends it", async () => {
    const records = Array.from({ length: BOARD_OPENS_AT }, (_, i) => rec(i, { fieldOffice: "HAR" }));
    const board = { ...boardOf(records, BOARD_OPENS_AT), offices: [{ code: "HAR", shared: BOARD_OPENS_AT }] };
    board.rows = records.map((r) => toBoardRow(r, true));
    vi.mocked(queryStatic).mockResolvedValue(board as never);
    const out = await html();
    expect(out).toContain('href="/i485-by-field-office/hartford-connecticut#timelines"');
    expect(out).toMatch(/By USCIS office:.*Hartford/s);
    expect(htmlText(out)).toContain("I-485 at Hartford");
    expect(out).toContain(`which opens at ${OFFICE_LIST_OPENS_AT} shared timelines from that office`);
  });

  it("renders against a backend older than the office fields", async () => {
    // Deploy skew: no `offices`, and rows with no `office`.
    const older = boardOf(Array.from({ length: 25 }, (_, i) => rec(i)));
    vi.mocked(queryStatic).mockResolvedValue(older as never);
    const out = await html();
    expect(out).toContain("<table");
    expect(out).not.toContain("By USCIS office:");
    expect(out).toContain('href="/i485-by-field-office"');
  });

  it("answers the questions people ask, in the page and in its structured data, with the floors the backend holds", async () => {
    vi.mocked(queryStatic).mockResolvedValue(boardOf([rec(0)]) as never);
    const out = await html();
    expect(out).toContain("FAQPage");
    expect(out).toContain("Are these USCIS&#x27;s processing times?");
    expect(out).toContain(`only once ${BOARD_OPENS_AT} people have shared (${OFFICE_LIST_OPENS_AT} for one office&#x27;s list)`);
    expect(out).toContain("It needs no account and no case number.");
  });

  describe("the first screen, with every source's figures", () => {
    const step = (id: string, label: string, group: StepFigure["group"], median: number): StepFigure => ({
      id, label, group, verified: false, n: 120, windowDays: 183, median, p25: median - 30, p75: median + 30,
      before: { median: median - 8, n: 100 }, allTime: 400, months: [],
    });
    const summary: ReportedSummary = {
      today: "2026-11-23",
      headline: { cases: 23717, heard: 5200, heardDays: 365, greenCards30: 412, i140s30: 1203, perm30: 3100 },
      week: { from: "2026-11-17", through: "2026-11-23", steps: [{ id: "gc", label: "Green cards", count: 61 }] },
      steps: [
        step("i485-gc", "I-485 filed to green card", "i485", 290),
        step("perm", "PERM filed to decided", "perm", 480),
        step("i140-premium", "I-140 with premium processing", "i140", 12),
      ],
      waiting: { open: false, heardDays: 365, heard: 0, byStage: [], lines: [], unlisted: 0 },
      i140: [],
    };

    beforeEach(() => {
      vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
      vi.mocked(getReportedSummary).mockResolvedValue(summary);
      vi.mocked(queryStatic).mockResolvedValue(boardOf(Array.from({ length: 6 }, (_, i) => rec(i))) as never);
    });
    afterEach(() => vi.unstubAllEnvs());

    it("keeps the count of cases in the opening line and out of the figures, which are the three step durations", async () => {
      const out = (await html()).replace(/\s+/g, " ");
      expect(out).toContain(
        "How long each step from PERM to the green card took, from 23,717 employment-based cases people reported themselves, each person once.",
      );
      expect(out).not.toContain("Cases people reported");
      // Read as words: a label's program name sits in its own span (KeepWhole).
      const text = htmlText(out);
      for (const label of ["I-485 filed to green card", "PERM filed to decided", "PERM-based I-140 with premium"]) {
        expect(text).toContain(label);
      }
    });

    it("says its step figures are employment-based, and shows family-based cases apart only when they have figures", async () => {
      const first = htmlText(await html());
      expect(first).toContain("These are employment-based cases, except the consulate steps, which count every kind of visa.");
      expect(first).toMatch(/Family-based cases aren(?:'|&#x27;)t counted in them\./);
      expect(await html()).not.toContain('id="family-h"');
      vi.mocked(getFamilySummary).mockResolvedValueOnce({ ...summary, steps: [step("i485-gc", "I-485 filed to green card", "i485", 300)] });
      const raw = await html();
      const out = htmlText(raw);
      expect(raw).toContain('id="family-h"');
      expect(out).toContain("Family-based cases have their own figures below.");
      expect(out).toContain("never in the employment-based figures above");
      // The build's heading audit refuses two headings with the same words on one page.
      const heads = [...raw.matchAll(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/g)].map((m) => htmlText(m[1] ?? "").trim().toLowerCase());
      expect(heads.filter((h, i) => heads.indexOf(h) !== i)).toEqual([]);
    });

    it("puts the way to add your dates right under the answer figures", async () => {
      const out = await html();
      const lede = out.indexOf("How long each step from PERM");
      // The form's own fold, drawn by the server so it doesn't push the figures down when the scripts start.
      const form = out.indexOf('id="share"');
      // The fold's own words, after the sentence above it that says them too.
      const add = out.indexOf("Add your dates", form);
      // The step's name as drawn: its program name in its own span (KeepWhole).
      const figures = out.search(/I-485(?:<\/span>)? filed to green card/);
      expect(lede).toBeGreaterThan(-1);
      expect(figures).toBeGreaterThan(lede);
      expect(form).toBeGreaterThan(figures);
      expect(add).toBeGreaterThan(form);
      // Still above everything else the page holds.
      expect(add).toBeLessThan(out.indexOf("How long each step took", lede + 1));
    });

    it("draws the RFE and H-4 figures beside the case from the summary, and nothing while none has a figure", async () => {
      const side = (id: string, label: string, median: number | null) => ({
        ...step(id, label, "i485", median ?? 0), group: "side" as const, median, p25: median, p75: median,
      });
      vi.mocked(getReportedSummary).mockResolvedValue({
        ...summary,
        side: [side("rfe-answer", "I-140 RFE issued to answered", 74), side("h4-i539", "H-4 extension, filed to approved", null)],
      });
      const out = htmlText(await html());
      expect(out).toContain("Beside the case: RFEs, Supplement J, H-4");
      expect(out).toContain("I-140 RFE issued to answered");
      expect(out).toContain("waited 74 days or less");
      expect(out).toMatch(/Too few cases yet for a figure:\s*H-4 extension, filed to approved/);
      vi.mocked(getReportedSummary).mockResolvedValue({ ...summary, side: [side("h4-i539", "H-4 extension, filed to approved", null)] });
      expect(htmlText(await html())).not.toContain("Beside the case");
      // The consulate's steps have a heading of their own, never under the case's.
      vi.mocked(getReportedSummary).mockResolvedValue({ ...summary, side: [side("hold-visa", "221(g) to visa issued", 31)] });
      const consulate = htmlText(await html());
      expect(consulate).toContain("The consulate interview and after");
      expect(consulate).toContain("221(g) to visa issued");
      expect(consulate).not.toContain("Beside the case");
    });

    it("gives the last 30 days' green cards in the week's approvals, not as a fourth figure", async () => {
      // The words as read, without the tags around the figure.
      const out = (await html()).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
      const week = out.indexOf("Approvals reported this week");
      const month = out.indexOf("In the last 30 days:");
      expect(week).toBeGreaterThan(-1);
      expect(month).toBeGreaterThan(week);
      expect(out).toContain("In the last 30 days: 412 green cards, with 1,203 I-140 and 3,100 PERM decisions, reported by the people who got them.");
    });
  });

  it("lists an RFE reason once five give it, never one person's, and renders a sentence when Convex can't be reached", async () => {
    vi.mocked(queryStatic).mockResolvedValue(boardOf([0, 1, 2, 3, 4].map(() => rec(0))) as never);
    expect(await html()).toContain("The employer&#x27;s ability to pay the wage");
    vi.mocked(queryStatic).mockResolvedValue(boardOf([rec(0)]) as never);
    const one = await html();
    expect(one).toContain("How the RFEs on the timelines shared here ended.");
    expect(one).not.toContain("ability to pay the wage");
    vi.mocked(queryStatic).mockRejectedValue(new Error("down"));
    expect(await html()).toContain("can&#x27;t be read right now");
  });
});
