// @vitest-environment jsdom
/**
 * One USCIS office's page: USCIS's own counts for that office, said plainly, with nothing invented where the file
 * is silent (a withheld cell, an office the newest file doesn't list, a wait per office).
 */
import { fireEvent, getByRole, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OFFICE_LIST_OPENS_AT, toOfficeRow, type TimelineRecord } from "@/lib/communityTimeline";
import type { PlaceSummary, StepFigure } from "@/lib/reportedSummary";
import type { OfficeQuarter, OfficeRow } from "@/lib/uscisQuarterlyShape";

vi.mock("server-only", () => ({}));
// Async server parts of their own: a test's synchronous render would wait on them for ever.
vi.mock("@/components/updates/UpdatesHere", () => ({ UpdatesHere: () => null }));
vi.mock("@/components/uscis/SilentUpdateLink", () => ({ SilentUpdateLink: () => null }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  // The medians' chart (ChartTips) opens a mark's link through the router.
  useRouter: () => ({ push: vi.fn() }),
}));
const getI485OfficeQuarters = vi.fn();
const getUscisPosted = vi.fn();
// The office's citizenship applications: none held unless a test says so.
const getN400OfficeQuarters = vi.fn(async () => ({ newest: null, rows: [] }) as unknown);
// And its family petitions, the same.
const getI130OfficeQuarters = vi.fn(async () => ({ newest: null, rows: [] }) as unknown);
vi.mock("@/lib/db/uscisQuarterly", () => ({ getI485OfficeQuarters, getN400OfficeQuarters, getI130OfficeQuarters, getOfficeCaseYears: async () => null }));
const getPostedHistory = vi.fn(async () => [] as [string, number][]);
vi.mock("@/lib/db/uscisPosted", () => ({ getUscisPosted, getPostedHistory, getLastPosted: async () => null }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
const queryStatic = vi.fn();
vi.mock("@/lib/convexStatic", () => ({ queryStatic }));
const getOfficeReportedCases = vi.fn();
const getReportedCasesBuiltAt = vi.fn(async () => Date.UTC(2026, 10, 19, 18, 16));
vi.mock("@/lib/db/communityReports", () => ({ getOfficeReportedCases, getReportedCasesBuiltAt }));
const getSampleMonths = vi.fn(async () => null as unknown);
vi.mock("@/lib/db/uscisSample", () => ({ getSampleMonths, getSampleCenters: async () => null }));
// The office's figures over every source, the shared timelines among them (the hourly build's summary, D7).
const getOfficeSummary = vi.fn(async () => null as PlaceSummary | null);
const getOfficeFamilySummary = vi.fn(async () => null as PlaceSummary | null);
vi.mock("@/lib/db/reportedSummary", () => ({ getOfficeSummary, getOfficeFamilySummary, getCenterSummaries: async () => null, placeHeld: async () => undefined }));

const { default: UscisOfficePage, generateStaticParams, generateMetadata } = await import("../page");

const row = (
  code: string,
  office: string,
  state: string,
  emp: [number | null, number | null, number | null, number | null],
  fam = 100,
  famMore: [number | null, number | null, number | null] = [null, null, null],
): OfficeRow =>
  ({
    state,
    office,
    code,
    suppressed: 0,
    empReceived: emp[0],
    empApproved: emp[1],
    empDenied: emp[2],
    empPending: emp[3],
    famReceived: famMore[0],
    famApproved: famMore[1],
    famDenied: famMore[2],
    famPending: fam,
  }) as unknown as OfficeRow;

const quarter = (fy: number, q: number, end: string, rows: OfficeRow[]): OfficeQuarter => ({
  fy,
  quarter: q,
  quarterEnd: end,
  sourceFile: "i485_performance_data_fy2026_q3.xlsx",
  byCode: Object.fromEntries(rows.map((r) => [r.code, r])),
});

const QUARTERS = [
  quarter(2026, 2, "2026-03-31", [
    row("HAR", "Hartford", "Connecticut", [419, 460, 12, 1874]),
    row("BOS", "Boston", "Massachusetts", [900, 300, 20, 5000]),
    row("NBC", "National Benefits Center", "Service Center", [10, 9000, 50, 60000]),
  ]),
  quarter(2026, 3, "2026-06-30", [
    row("HAR", "Hartford", "Connecticut", [1118, 266, 18, 2699], 1200, [400, 280, 20]),
    row("BOS", "Boston", "Massachusetts", [950, 310, null, 5200]),
    row("NBC", "National Benefits Center", "Service Center", [12, 9500, 60, 61000]),
  ]),
];
const POSTED = {
  published: "2026-10-19",
  newest: [{ form: "I-485", subtype: "131A", office: "FOD", posted: 9.5 }],
};

const page = async (office: string) => {
  const { container } = render(await UscisOfficePage({ params: Promise.resolve({ office }) }));
  return { container, text: (container.textContent ?? "").replace(/\s+/g, " ") };
};

/** What `communityTimelines.office` answers for these shared timelines, built with the backend's own rules. */
function sharedView(n: number) {
  const records = Array.from({ length: n }, (_, i) => ({
    public: true,
    status: "approved",
    updatedAt: Date.UTC(2026, 8, 1),
    i485FiledOn: "2025-05-01",
    biometricsOn: `2025-06-${String(10 + i).padStart(2, "0")}`,
    greenCardOn: "2026-02-20",
  })) as TimelineRecord[];
  const open = n >= OFFICE_LIST_OPENS_AT;
  return {
    total: n,
    shared: n,
    opensAt: OFFICE_LIST_OPENS_AT,
    open,
    capped: false,
    rows: open ? records.map((r) => toOfficeRow(r)) : [],
  };
}

beforeEach(() => {
  // A pick from an earlier test stays in the address; each test opens the page fresh.
  window.history.replaceState(null, "", "/i485-by-field-office");
  getI485OfficeQuarters.mockResolvedValue(QUARTERS);
  getUscisPosted.mockResolvedValue(POSTED);
  queryStatic.mockReset();
  queryStatic.mockResolvedValue(sharedView(0));
  getOfficeReportedCases.mockReset();
  getOfficeReportedCases.mockResolvedValue([]);
  getSampleMonths.mockReset();
  getSampleMonths.mockResolvedValue(null);
  getOfficeSummary.mockReset();
  getOfficeSummary.mockResolvedValue(null);
});

/** A case people reported at the San Fernando Valley office (src/lib/reportedCases.ts). */
const reportedCase = (n: number, transferDate: string, approvalDate: string | null, sources = ["sfv-filers"], maybeRepeats = 0) => ({
  id: `${sources[0]}:${n}`, sources, category: "EB-3", chargeability: "ROW", priorityDate: "2024-06-15", priorityNote: null,
  receiptDate: "2026-05-01", biometricsDate: "2026-05-20", transferDate, approvalDate, cardDate: null,
  visaAvailable: approvalDate ? null : true, status: "H1B", asOf: "2026-11-17", maybeRepeats,
});

/** The line under the heading, marked as the page's answer. */
const lead = (container: HTMLElement) => (container.querySelector("header [data-answer]")?.textContent ?? "").replace(/\s+/g, " ").trim();
/** The first screen's figure cards a reader sees (the picked group's), in order: each card's label and its value. */
const cards = (container: HTMLElement | Document) =>
  [...container.querySelectorAll("#how-long [data-source-kind]")].filter((c) => !c.closest("[hidden]")).map((c) => ({
    kind: c.getAttribute("data-source-kind"),
    label: c.querySelector("p")?.textContent?.trim(),
    value: c.querySelectorAll("p")[1]?.textContent?.trim(),
  }));
/** True when the node sits inside a fold that starts shut. */
const folded = (node: Element | null | undefined) => !!node?.closest("details:not([open])");
/** The element whose own text holds `words`, found anywhere in the page. */
const holding = (container: HTMLElement, words: string) =>
  [...container.querySelectorAll("p, li")].find((el) => (el.textContent ?? "").replace(/\s+/g, " ").includes(words));

const step = (id: string, label: string, median: number | null, n = 12, windowDays: number | null = 365): StepFigure => ({
  id, label, group: "i485", verified: false, n, windowDays, median, p25: median === null ? null : Math.max(0, median - 40),
  p75: median === null ? null : median + 40, before: null, allTime: n + 8, months: [],
});

describe("a USCIS office's page", () => {
  it("answers first with the office's own quarter, in 25 words at most, then USCIS's posted time with its posting's day", async () => {
    const { container, text } = await page("hartford-connecticut");
    expect(container.querySelector("h1")?.textContent).toBe("I-485 processing time at the Hartford field office");
    expect(lead(container)).toBe(
      "I-485 processing time at the Hartford field office, Apr to Jun 2026: 266 employment-based approved (down from 460), 2,699 waiting (up from 1,874).",
    );
    expect(text).toContain("USCIS posts 9.5 months for employment-based I-485s at every field office, as of October 19, 2026.");
    expect(lead(container).split(/\s+/).length).toBeLessThanOrEqual(25);
    expect(cards(container)).toEqual([{ kind: "official", label: "Posted time, employment-based", value: "9.5 months" }]);
    expect(text).toContain("For every field office together, in USCIS's October 19, 2026 posting.");
    // The office's own counts lead the first screen, with their day, in the quarter's ledger.
    const ledger = container.querySelector("#this-quarter [data-answer]")!;
    expect(ledger.textContent).toContain("2,699");
    expect(ledger.textContent).toContain("employment-based I-485s pending here");
    expect(ledger.textContent).toContain("through Jun 30 2026");
  });

  it("puts this office's own posted time and people's interview and green card figures on the first screen, USCIS's first", async () => {
    getPostedHistory.mockResolvedValueOnce([
      ["2025-10-20", 17],
      ["2026-10-19", 14.5],
    ]);
    getUscisPosted.mockResolvedValueOnce({ ...POSTED, newest: [...POSTED.newest, { form: "I-485", subtype: "131A-FAM", office: "HAR", posted: 14.5 }] });
    getOfficeSummary.mockResolvedValueOnce({
      today: "2026-11-25",
      cases: 40,
      steps: [
        step("i485-bio", "I-485 filed to biometrics", 30),
        step("i485-interview", "I-485 filed to interview", 210, 9, 183),
        step("i485-gc", "I-485 filed to green card", 295),
        step("office-gc", "Move to a field office to green card", null),
        step("interview-gc", "Interview to green card", 20, 7),
      ],
    });
    const { container, text } = await page("hartford-connecticut");
    expect(text).toContain(
      "USCIS posts 9.5 months for employment-based I-485s at every field office and 14.5 months for family-based ones here, as of October 19, 2026.",
    );
    // More employment-based cases are pending here, so the page opens on them: the family-based card waits in its group.
    expect(cards(container)).toEqual([
      { kind: "official", label: "Posted time, employment-based", value: "9.5 months" },
      // To the green card, then to the interview and on from it; a step without a figure isn't a card.
      { kind: "community", label: "I-485 filed to green card", value: "295 days" },
      { kind: "community", label: "I-485 filed to interview", value: "210 days" },
      { kind: "community", label: "Interview to green card", value: "20 days" },
    ]);
    fireEvent.click(getByRole(container, "radio", { name: "Family-based I-485" }));
    expect(cards(container)).toEqual([{ kind: "official", label: "Posted time, family-based, Hartford", value: "14.5 months" }]);
    expect(text).toContain("17 months on October 20, 2025");
    expect(text).toContain("The median of 9 people here, in the last 6 months.");
  });

  it("answers with USCIS's posted time, then what people report, where the newest file doesn't list the office, and with its counts at a center", async () => {
    getUscisPosted.mockResolvedValueOnce(null);
    getOfficeSummary.mockResolvedValueOnce({ today: "2026-11-25", cases: 30, steps: [step("i485-gc", "I-485 filed to green card", 295)] });
    const anchorage = await page("anchorage-alaska");
    expect(lead(anchorage.container)).toBe("People whose I-485 was here report a median of 295 days from filing to the green card, in the last 12 months.");
    const nbc = await page("national-benefits-center");
    expect(lead(nbc.container)).toBe(
      "I-485 processing time at the National Benefits Center, Apr to Jun 2026: 9,500 employment-based approved (up from 9,000), 61,000 waiting (up from 60,000).",
    );
    expect(lead(nbc.container).split(/\s+/).length).toBeLessThanOrEqual(25);
  });

  it("never prints a withheld count as a number in the first sentence", async () => {
    getI485OfficeQuarters.mockResolvedValueOnce([quarter(2026, 3, "2026-06-30", [row("HAR", "Hartford", "Connecticut", [null, null, null, 0])])]);
    const { container } = await page("hartford-connecticut");
    expect(lead(container)).toBe("I-485 processing time at the Hartford field office, Apr to Jun 2026: 1 to 9 employment-based approved, 0 waiting.");
  });

  it("says a center USCIS's file only lists as deciding cases holds none, once, and never ranks or paces a pile of zero", async () => {
    const nbc = (approved: number, denied: number) =>
      row("NBC", "National Benefits Center", "Service Center", [0, approved, denied, 0], 0, [0, 814, 5577]);
    getI485OfficeQuarters.mockResolvedValueOnce([
      quarter(2026, 3, "2026-06-30", [nbc(3531, 993)]),
      quarter(2026, 4, "2026-09-30", [nbc(761, 1527)]),
    ]);
    getUscisPosted.mockResolvedValueOnce(null);
    const { container, text } = await page("national-benefits-center");
    expect(lead(container)).toBe(
      "I-485 processing time at the National Benefits Center, Jul to Sep 2026: 761 employment-based approved (down from 3,531), 1,527 denied (up from 993), none waiting.",
    );
    expect(lead(container).split(/\s+/).length).toBeLessThanOrEqual(25);
    expect(text).toContain("USCIS's file lists no I-485 as received by or waiting at this center in any of these quarters, only the ones it decided.");
    expect(text).not.toMatch(/0\.0 quarters|largest pile|cases were waiting here|held 0/);
  });

  it("keeps every method, caveat and explainer word for word in a fold under what it explains, shut to start", async () => {
    getOfficeSummary.mockResolvedValueOnce({ today: "2026-11-25", cases: 30, steps: [step("i485-gc", "I-485 filed to green card", 295)] });
    const { container } = await page("hartford-connecticut");
    for (const words of [
      "That's the time within which it decided 8 cases in 10. It posts no separate time for Hartford.",
      "This compares how busy offices are. It doesn't tell you how long any one case will take.",
      "Pending means still waiting on the last day of that quarter.",
      "Source: USCIS's quarterly count, as of June 30, 2026.",
      "These are green card cases filed through a relative, such as a husband, wife or parent who's a US citizen or holds a green card.",      "Each step counts the cases that finished it in the last 6 months, or 12 when 6 hold too few.",
      "It doesn't publish a wait per office.",
      "USCIS doesn't publish how long one office takes, so this part comes from people whose I-485 was here.",
    ]) {
      const el = holding(container, words);
      expect(el, words).toBeDefined();
      expect(folded(el), words).toBe(true);
    }
    // The heading of what can't be told stays in the outline, on its fold.
    expect(container.querySelector("details#limits summary h2")?.textContent).toBe("What these numbers can't tell you");
    expect(folded(container.querySelector('a[href^="https://www.uscis.gov/about-us/find-a-uscis-office"]'))).toBe(true);
    // The figures themselves stay open.
    expect(folded(container.querySelector("#quarters table"))).toBe(false);
    expect(folded(container.querySelector("#how-long [data-source-kind]"))).toBe(false);
  });

  it("lists its quarters newest first, and says where its pile stands among field offices", async () => {
    const { container, text } = await page("hartford-connecticut");
    const firstCells = [...container.querySelectorAll("#quarters tbody tr")].map((tr) => tr.querySelector("th")?.firstChild?.textContent?.trim());
    expect(firstCells).toEqual(["Apr to Jun 2026", "Jan to Mar 2026"]);
    // 2,699 pending against 266 + 18 decisions; Boston holds more, so Hartford is 2nd of the 2 field offices.
    expect(text).toContain("This office decided 284 cases in its latest quarter. At that pace, it would need about 9.5 quarters, or about 2.4 years, to get through every case it has waiting. That's the 2nd largest pile of 2 field offices.");
    expect(text).toContain("It doesn't tell you how long any one case will take.");
    expect(text).toContain("Pending means still waiting on the last day of that quarter.");
  });

  it("names its family-based step times apart from the employment ones, so no heading repeats", async () => {
    const gc: StepFigure = {
      id: "i485-gc", label: "I-485 filed to green card", group: "i485", verified: false, n: 12, windowDays: 365,
      median: 295, p25: 250, p75: 330, before: null, allTime: 20, months: [],
    };
    getOfficeSummary.mockResolvedValueOnce({ today: "2026-11-25", cases: 30, steps: [gc] });
    getOfficeFamilySummary.mockResolvedValueOnce({ today: "2026-11-25", cases: 12, steps: [gc] });
    const { container } = await page("hartford-connecticut");
    const heads = [...container.querySelectorAll("h2,h3,h4")].map((h) => h.textContent?.trim().toLowerCase());
    expect(heads.filter((h, i) => heads.indexOf(h) !== i)).toEqual([]);
  });

  it("gives family-based I-485s their own figures, pace, place and table", async () => {
    const { container, text } = await page("hartford-connecticut");
    expect(text).toContain("Family-based I-485s here");
    expect(getByRole(container, "radio", { name: "Family-based I-485" })).toBeTruthy();
    // 1,200 pending against 280 + 20 decisions; Boston's 100 is smaller, so Hartford's pile is the largest of the 2.
    expect(text).toContain(
      "This office decided 300 family-based cases in its latest quarter. At that pace, it would need about 4.0 quarters, or about 1 year, to get through every family-based case it has waiting. That's the largest family-based pile of 2 field offices.",
    );
    // The counts a phone has no columns for sit under the quarter; the row's own cells hold them on a wide screen.
    const rows = [...container.querySelectorAll("#family-quarters tbody tr")];
    expect(rows[0]!.querySelector("th span.sm\\:hidden")?.textContent?.replace(/\s+/g, " ").trim()).toBe("Received: 400 Approved: 280 Denied: 20");
    const cells = rows.map((tr) => {
      const row = tr.cloneNode(true) as HTMLElement;
      row.querySelectorAll("th span").forEach((n) => n.remove());
      return row.textContent?.replace(/\s+/g, " ").trim();
    });
    expect(cells[0]).toBe("Apr to Jun 2026 400 280 20 1,200");
  });

  it("gives the one time USCIS posts for every field office, and says there's none for this office alone", async () => {
    const { text } = await page("hartford-connecticut");
    expect(text).toContain("9.5 months, as of its October 19, 2026 posting");
    expect(text).toContain("It posts no separate time for Hartford.");
  });

  it("gives this office's own family-based time and its history, and the papers an I-485 waits on", async () => {
    getPostedHistory.mockResolvedValueOnce([
      ["2022-03-14", 20],
      ["2025-10-20", 17],
      ["2026-10-19", 14.5],
    ]);
    getUscisPosted.mockResolvedValueOnce({
      ...POSTED,
      newest: [
        ...POSTED.newest,
        { form: "I-485", subtype: "131A-FAM", office: "HAR", posted: 14.5 },
        { form: "I-485", subtype: "131A-FAM", office: "BUF", posted: 10 },
        { form: "I-485", subtype: "131A-FAM", office: "CHI", posted: 18.5 },
        { form: "I-765", subtype: "147-C9", office: "NBC", posted: 12, label: "Based on a pending I-485 adjustment application [(c)(9)]", officeLabel: "National Benefits Center" },
        { form: "I-131", subtype: "141B-OTH", office: "SCD", posted: 26.5, label: "Advance parole", officeLabel: "Service Center Operations (SCOPS)" },
      ],
    });
    const { text } = await page("hartford-connecticut");
    expect(getPostedHistory).toHaveBeenCalledWith("I-485", "131A-FAM", "HAR");
    expect(text).toContain(
      "The one time USCIS posts for Hartford alone is for family-based I-485s: 14.5 months, as of its October 19, 2026 posting, down from 17 months in its October 20, 2025 posting. Of the 3 offices it posts that time for, one posts a shorter one.",
    );
    expect(text).toContain("Family-based, Hartford");
    expect(text).toContain(
      "While an I-485 waits, USCIS posts 12 months for a work permit based on it (I-765, category (c)(9), at the National Benefits Center) and 26.5 months for advance parole (I-131, at Service Center Operations (SCOPS)), as of its October 19, 2026 posting.",
    );
  });

  it("says nothing of an office's own time when USCIS posts none for it", async () => {
    const { text } = await page("hartford-connecticut");
    expect(text).not.toContain("alone is for family-based");
  });

  it("prints a withheld cell as withheld, never as a number", async () => {
    const { container } = await page("hartford-connecticut");
    expect(container.querySelectorAll("tbody td").length).toBeGreaterThan(0);
    const boston = await page("boston-massachusetts");
    const newestRow = boston.container.querySelector("tbody tr");
    expect(newestRow?.textContent).toContain("withheld");
    // With the denials withheld there's no pace to divide by, so no "quarters of work" is claimed.
    expect(boston.text).not.toContain("quarters of work");
  });

  it("answers the questions people ask about an office in its structured data", async () => {
    const { container } = await page("hartford-connecticut");
    const blocks = [...container.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? "{}"));
    const faq = blocks.find((b) => b["@type"] === "FAQPage");
    expect(faq.mainEntity.map((q: { name: string }) => q.name)).toContain("How many employment-based I-485s are pending at the Hartford field office?");
    expect(JSON.stringify(faq)).toContain("2,699");
    const dataset = blocks.find((b) => b["@type"] === "Dataset");
    expect(dataset.dateModified).toBe("2026-06-30");
    expect(dataset.spatialCoverage.name).toBe("Hartford, Connecticut");
  });

  it("asks the backend for this office's shared timelines by USCIS's code, and links to them from the top", async () => {
    const { container, text } = await page("hartford-connecticut");
    expect(queryStatic.mock.calls[0]![1]).toEqual({ office: "HAR" });
    const link = container.querySelector('a[href="#timelines"]')!;
    expect(link.textContent).toBe("Timelines people shared from here");
    // Right under the answer, before any section.
    expect(link.compareDocumentPosition(container.querySelector("#quarters")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector("#timelines h2")?.textContent).toBe("Timelines people shared from the Hartford office");
    expect(text).toContain("Nobody has shared a timeline from the Hartford office yet.");
  });

  it("puts people's own timelines under USCIS's figures, and answers the wait question from every source as theirs", async () => {
    queryStatic.mockResolvedValue(sharedView(5));
    const gc: StepFigure = {
      id: "i485-gc", label: "I-485 filed to green card", group: "i485", verified: false, n: 12, windowDays: 365,
      median: 295, p25: 250, p75: 330, before: null, allTime: 20, months: [],
    };
    getOfficeSummary.mockResolvedValue({ today: "2026-11-25", cases: 30, steps: [gc] });
    const { container } = await page("hartford-connecticut");
    const section = container.querySelector("#timelines")!;
    expect(section.textContent).toContain("5 timelines");
    expect(section.querySelectorAll("tbody tr")).toHaveLength(5);
    // USCIS's own quarters come first on the page.
    expect(container.querySelector("#quarters")!.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const faq = [...container.querySelectorAll('script[type="application/ld+json"]')].map((n) => n.textContent ?? "").find((t) => t.includes("FAQPage"))!;
    expect(faq).toContain("How long did people at the Hartford field office wait for their I-485?");
    expect(faq).toContain("The 12 people who reported a finished I-485 at the Hartford field office");
    expect(faq).toContain("report a median of 295 days from filing the I-485 to the green card, over the last 12 months.");
    expect(faq).toContain("self-reported");
    expect(container.querySelector("#reported-figures tbody")!.textContent).toContain("295 days");
    // The shared timelines work out no median of their own: the office's one figure is the summary's.
    expect(section.textContent).not.toContain("Median");
  });

  it("gives no median in the answer while the summary has none, and says the page shows one once five have shared", async () => {
    queryStatic.mockResolvedValue(sharedView(5));
    const { container } = await page("hartford-connecticut");
    const faq = [...container.querySelectorAll('script[type="application/ld+json"]')].map((n) => n.textContent ?? "").find((t) => t.includes("FAQPage"))!;
    expect(faq).toContain("it shows a median once five have");
    expect(faq).not.toMatch(/report a median/);
  });

  it("names a failed read of the timelines, and still shows USCIS's figures", async () => {
    queryStatic.mockRejectedValue(new Error("down"));
    const { text } = await page("hartford-connecticut");
    expect(text).toContain("The shared timelines can't be read right now.");
    expect(text).not.toContain("Nobody has shared");
    expect(text).toContain("9.5 months for employment-based I-485s");
    expect(text).toContain("2,699 employment-based I-485s pending here");
  });

  it("says where a case is held only in USCIS's own words: a transfer notice, and the notice that names the office", async () => {
    const { text } = await page("hartford-connecticut");
    expect(text).toContain("USCIS says it sends a transfer notice when it moves a case, and an interview or appointment notice names the office to go to.");
    expect(text).not.toMatch(/online account (says|names)/);
  });

  it("names a center as a center and claims no field-office time for it", async () => {
    const { container, text } = await page("national-benefits-center");
    expect(container.querySelector("h1")?.textContent).toBe("I-485 processing time at the National Benefits Center");
    expect(text).not.toContain("The processing time USCIS posts");
    expect(text).toContain("largest pile of 1 centers");
  });

  it("shows no figures for an office the newest file doesn't list", async () => {
    const { container, text } = await page("anchorage-alaska");
    expect(container.querySelector("h1")?.textContent).toBe("I-485 processing time at the Anchorage field office");
    expect(container.querySelector("table")).toBeNull();
    expect(text).toContain("USCIS's newest quarterly file doesn't list the Anchorage field office");
  });

  it("is a page for every office in the list and for nothing else", async () => {
    expect(generateStaticParams()).toHaveLength(103);
    await expect(UscisOfficePage({ params: Promise.resolve({ office: "not-an-office" }) })).rejects.toThrow("NOT_FOUND");
    await expect(generateMetadata({ params: Promise.resolve({ office: "not-an-office" }) })).rejects.toThrow("NOT_FOUND");
  });

  it("lists the cases people reported for the office, each source credited, with each transfer day's count", async () => {
    getOfficeReportedCases.mockResolvedValue([
      reportedCase(1, "2026-06-06", "2026-07-26", ["sfv-filers", "reddit"]),
      reportedCase(2, "2026-06-06", "2026-07-16"),
      reportedCase(3, "2026-06-06", "2026-08-05"),
      reportedCase(4, "2026-09-24", null, ["reddit"], 1),
    ]);
    const { container, text } = await page("san-fernando-valley-california");
    expect(getOfficeReportedCases).toHaveBeenCalledWith("SFV");
    expect(text).toContain("Cases people reported here");
    expect(text).toContain("4 employment-based I-485s at the San Fernando Valley field office, reported by the people themselves. 3 say they were approved.");
    // Where they were reported, and how they're counted, wait in the section's fold.
    expect(folded(holding(container, "Reported in the San Fernando Filers sheet and Reddit."))).toBe(true);
    expect(folded(holding(container, "Nothing here is checked"))).toBe(true);
    expect(text).toContain("counted once when three of its dates match");
    expect(text).toContain("4 cases people reported here");
    const cells = [...container.querySelectorAll("#reported-cases tbody tr")].map((r) => r.lastElementChild?.textContent?.trim());
    expect(cells).toContain("San Fernando Filers, Reddit");
    expect(cells).toContain("Reddit (may repeat another case)");
    const link = [...container.querySelectorAll("a")].find((a) => a.textContent === "Open the San Fernando Filers sheet");
    expect(link?.getAttribute("href")).toMatch(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+\/htmlview$/);
    expect(link?.getAttribute("target")).toBe("_blank");
    // Cases, approved, median days, still waiting; the last two print under the day on a phone.
    const june = [...container.querySelectorAll("tr")].find((r) => r.textContent?.startsWith("Jun 6, 2026"));
    expect([...(june?.querySelectorAll("td") ?? [])].map((td) => td.textContent?.trim())).toEqual(["3", "3", "50", "0"]);
    expect(june?.querySelector("[data-folded]")?.textContent).toContain("Median days to approval: 50");
  });

  it("shows no reported-cases section for an office nobody reported", async () => {
    const { text } = await page("hartford-connecticut");
    expect(text).not.toContain("Cases people reported here");
    expect(text).not.toContain("cases people reported here");
  });

  it("says the reported cases can't be read when the read fails, never that there are none", async () => {
    getOfficeReportedCases.mockRejectedValue(new Error("connection reset"));
    const { text } = await page("san-fernando-valley-california");
    expect(text).toContain("The cases people reported here can't be read right now");
  });

  it("titles the page with the phrase people search and keeps it short", async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ office: "hartford-connecticut" }) });
    expect(meta.title).toBe("Hartford USCIS Field Office Processing Times");
    const long = await generateMetadata({ params: Promise.resolve({ office: "charlotte-amalie-us-virgin-islands" }) });
    expect(String(long.title).length).toBeLessThanOrEqual(45);
    expect(meta.alternates?.canonical).toBe("/i485-by-field-office/hartford-connecticut");
  });

  describe("our USCIS sample's I-485 figure, on the six centers' pages", () => {
    const figure = (counted: number, share: number) => ({
      counted, walked_cases: 0, drawn_cases: counted, rest_unknown: false, rest_share: 1,
      groups: {
        approved: { count: Math.round(counted * share), estimated: 0, share, low: Math.max(0, share - 0.05), high: share + 0.05 },
        denied: { count: 0, estimated: 0, share: 0, low: 0, high: 0.1 }, withdrawn: { count: 0, estimated: 0, share: 0, low: 0, high: 0.1 },
        closed: { count: 0, estimated: 0, share: 0, low: 0, high: 0.1 }, revoked: { count: 0, estimated: 0, share: 0, low: 0, high: 0.1 },
        rfe: { count: 0, estimated: 0, share: 0, low: 0, high: 0.1 }, waiting: { count: 0, estimated: 0, share: 0, low: 0, high: 1 },
      },
    });
    const SAMPLE = {
      as_of: "2026-11-25",
      groups: [],
      by_month: {
        "2026-08": { "I-485": figure(60, 0.1) },
        "2026-09": { "I-485": figure(83, 0.012) },
        "2026-10": { "I-485": figure(4355, 0) },
        "2026-11": { "I-485": figure(47103, 0) },
      },
    };
    beforeEach(() => {
      getSampleMonths.mockReset();
      getSampleMonths.mockResolvedValue(SAMPLE);
    });

    it("shows the newest ended months with their margin and count, says it's IOE numbers only, and links the blocks", async () => {
      const { container } = await page("national-benefits-center");
      const section = container.querySelector("#sample")!;
      const text = (section.textContent ?? "").replace(/\s+/g, " ");
      expect(section.querySelector("h2")?.textContent).toBe("How far USCIS has got with I-485s");
      expect([...section.querySelectorAll("[data-source-kind]")].map((f) => f.getAttribute("data-source-kind"))).toEqual(["measured", "measured", "measured"]);
      expect(text).toContain("October 2026");
      expect(text).not.toContain("November 2026");
      expect(text).toContain("of 4,355 cases checked. Approved: likely 0% to 5.0%.");
      expect(text).toContain("Only I-485s with IOE numbers are in these months.");
      expect(text).toContain("not this center's alone");
      expect(section.querySelector('a[href="/uscis-receipt-blocks"]')).not.toBeNull();
    });

    it("leaves a field office's page without it, and never reads the sample there", async () => {
      const { container } = await page("hartford-connecticut");
      expect(container.querySelector("#sample")).toBeNull();
      expect(getSampleMonths).not.toHaveBeenCalled();
    });

    it("drops only its own section when the sample can't be read", async () => {
      getSampleMonths.mockRejectedValue(new Error("db down"));
      const { container, text } = await page("national-benefits-center");
      expect(container.querySelector("#sample")).toBeNull();
      expect(text).toContain("I-485s at the National Benefits Center");
    });
  });

  describe("the switch between employment-based, family-based and citizenship figures", () => {
    const WITH_N400 = {
      ...POSTED,
      newest: [
        ...POSTED.newest,
        { form: "I-485", subtype: "131A-FAM", office: "HAR", posted: 14.5 },
        { form: "N-400", subtype: "N400", office: "HAR", posted: 7.5, label: "Application for Naturalization" },
      ],
    };
    /** The page as the server renders it: no effect has run, no address has been read. */
    const served = async (office: string) =>
      new DOMParser().parseFromString(renderToStaticMarkup(await UscisOfficePage({ params: Promise.resolve({ office }) })), "text/html");
    const radios = (root: ParentNode) =>
      [...root.querySelectorAll('[role="radiogroup"] [role="radio"]')].map((r) => `${r.textContent}${r.getAttribute("aria-checked") === "true" ? " (picked)" : ""}`);
    const hidden = (el: Element | null) => !!el?.closest("[hidden]");

    it("serves the group most people here are in, with the other groups' parts in the HTML but hidden", async () => {
      getUscisPosted.mockResolvedValue(WITH_N400);
      // Hartford holds 2,699 employment-based cases and 1,200 family-based ones in USCIS's newest quarter.
      const doc = await served("hartford-connecticut");
      expect(radios(doc)).toEqual(["Employment-based I-485 (picked)", "Family-based I-485", "Citizenship (N-400)"]);
      expect(cards(doc)).toEqual([{ kind: "official", label: "Posted time, employment-based", value: "9.5 months" }]);
      expect(hidden(doc.querySelector("#quarters"))).toBe(false);
      expect(hidden(doc.querySelector("#family"))).toBe(true);
      expect(doc.querySelector("#family")?.textContent).toContain("1,200");
    });

    it("serves the family-based figures first where more people here are in that group", async () => {
      getI485OfficeQuarters.mockResolvedValue([
        QUARTERS[0]!,
        quarter(2026, 3, "2026-06-30", [
          row("HAR", "Hartford", "Connecticut", [100, 90, 3, 400], 1200, [400, 280, 20]),
          row("BOS", "Boston", "Massachusetts", [950, 310, null, 5200]),
        ]),
      ]);
      getUscisPosted.mockResolvedValue(WITH_N400);
      getPostedHistory.mockResolvedValueOnce([["2026-10-19", 14.5]]);
      const doc = await served("hartford-connecticut");
      expect(radios(doc)).toEqual(["Employment-based I-485", "Family-based I-485 (picked)", "Citizenship (N-400)"]);
      expect(cards(doc)).toEqual([{ kind: "official", label: "Posted time, family-based, Hartford", value: "14.5 months" }]);
      expect(hidden(doc.querySelector("#family"))).toBe(false);
      expect(hidden(doc.querySelector("#quarters"))).toBe(true);
    });

    it("opens on the group the address names, shows that group's figures only, and keeps a pick in the address", async () => {
      getUscisPosted.mockResolvedValue(WITH_N400);
      getPostedHistory.mockResolvedValueOnce([["2026-10-19", 14.5]]);
      window.history.replaceState(null, "", "/i485-by-field-office/hartford-connecticut?group=citizenship");
      const { container } = await page("hartford-connecticut");
      expect(radios(container)).toEqual(["Employment-based I-485", "Family-based I-485", "Citizenship (N-400) (picked)"]);
      expect(cards(container)).toEqual([{ kind: "official", label: "Posted time, N-400, Hartford", value: "7.5 months" }]);
      expect(hidden(container.querySelector("#quarters"))).toBe(true);
      expect(hidden(container.querySelector("#timelines"))).toBe(true);

      fireEvent.click(getByRole(container, "radio", { name: "Family-based I-485" }));
      expect(new URLSearchParams(window.location.search).get("group")).toBe("family");
      expect(window.location.pathname).toBe("/i485-by-field-office/hartford-connecticut");
      expect(cards(container)).toEqual([{ kind: "official", label: "Posted time, family-based, Hartford", value: "14.5 months" }]);
      expect(hidden(container.querySelector("#family"))).toBe(false);
      expect(hidden(container.querySelector("#timelines"))).toBe(false);
    });

    it("lists each group's shared timelines under its own group only", async () => {
      const at = (i: number, category?: string) =>
        ({ public: true, status: "approved", updatedAt: Date.UTC(2026, 8, 1 + i), i485FiledOn: "2025-05-01", greenCardOn: "2026-02-20", category }) as TimelineRecord;
      const records = [at(0), at(1, "eb2"), at(2, "eb3"), at(3, "family-ir"), at(4, "f2a")];
      queryStatic.mockResolvedValue({ total: 5, shared: 5, opensAt: OFFICE_LIST_OPENS_AT, open: true, capped: false, rows: records.map((r) => toOfficeRow(r)) });
      const { container } = await page("hartford-connecticut");
      const rowsShown = () =>
        [...container.querySelectorAll("#timelines tbody tr")].filter((r) => !hidden(r)).map((r) => r.querySelector("td")?.textContent?.trim());
      expect(rowsShown()).toHaveLength(3);
      fireEvent.click(getByRole(container, "radio", { name: "Family-based I-485" }));
      expect(rowsShown()).toEqual(["Spouse, parent or child under 21 of a US citizen", "F2A: spouse or child of a green card holder"]);
    });

    it("opens the group a link into the page points at", async () => {
      window.history.replaceState(null, "", "/i485-by-field-office/hartford-connecticut#family");
      const { container } = await page("hartford-connecticut");
      expect(radios(container)[1]).toBe("Family-based I-485 (picked)");
      expect(hidden(container.querySelector("#family"))).toBe(false);
    });

    it("moves the pick with the arrow keys, and shows no switch where the office holds one group", async () => {
      getUscisPosted.mockResolvedValue(WITH_N400);
      const { container } = await page("hartford-connecticut");
      const group = container.querySelector('[role="radiogroup"]')!;
      fireEvent.keyDown(group, { key: "ArrowRight" });
      expect(radios(container)[1]).toBe("Family-based I-485 (picked)");
      expect(document.activeElement?.textContent).toBe("Family-based I-485");
      fireEvent.keyDown(group, { key: "End" });
      expect(radios(container)[2]).toBe("Citizenship (N-400) (picked)");
      fireEvent.keyDown(group, { key: "ArrowRight" });
      expect(radios(container)[0]).toBe("Employment-based I-485 (picked)");
      // Boston: no family-based figure, timeline or posted time, and no citizenship figures.
      getUscisPosted.mockResolvedValue(POSTED);
      getI485OfficeQuarters.mockResolvedValue([quarter(2026, 3, "2026-06-30", [{ ...row("BOS", "Boston", "Massachusetts", [950, 310, 20, 5200]), famPending: null } as OfficeRow])]);
      const boston = await page("boston-massachusetts");
      expect(boston.container.querySelector('[role="radiogroup"]')).toBeNull();
      expect(hidden(boston.container.querySelector("#quarters"))).toBe(false);
    });
  });

  // Written by the inline literals before the move to getFAQPageSchema and datasetSchemaFor (Nov 25 2026), matched by
  // the helpers after it: the move changed how the nodes are written, never what they say.
  it.each(["hartford-connecticut", "national-benefits-center"])("renders the same JSON-LD through the shared helpers (%s)", async (slug) => {
    const { container } = await page(slug);
    const blocks = [...container.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? "null"));
    await expect(JSON.stringify(blocks, null, 1)).toMatchFileSnapshot(`./__snapshots__/jsonld-${slug}.json`);
  });
});
