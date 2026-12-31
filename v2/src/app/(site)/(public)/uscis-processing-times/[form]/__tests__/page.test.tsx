// @vitest-environment jsdom
/**
 * A USCIS form's page. What must hold here: the I-765 and I-131 pages lead with the row a pending I-485 waits on
 * (the (c)(9) work permit, advance parole), from USCIS's newest posting with its change over a year, and no other
 * form's page carries that sentence.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Async server parts of their own: a test's synchronous render would wait on them for ever.
vi.mock("@/components/updates/UpdatesHere", () => ({ UpdatesHere: () => null }));
vi.mock("@/components/uscis/SilentUpdateLink", () => ({ SilentUpdateLink: () => null }));
vi.mock("@/components/uscis/SilentUpdatesLine", () => ({ SilentUpdatesLine: () => null }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn() }),
  // The quarter picker reads the address.
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/time", async (orig) => ({ ...(await orig<typeof import("@/lib/time")>()), easternDay: () => "2026-11-18" }));
const getUscisFormRows = vi.fn(async () => []);
const getHistoricalMedians = vi.fn(async () => null);
const getOptQuarters = vi.fn(async () => [] as unknown[]);
const getOfficesByPending = vi.fn(async () => [] as string[]);
vi.mock("@/lib/db/uscisQuarterly", () => ({
  getUscisFormMedianSeries: async () => [],
  getUscisFormMedian: async () => null,
  getUscisFormRows,
  getUscisFormYears: async () => null,
  getHistoricalMedians,
  getOfficesByPending,
  getI130Offices: async () => null,
  getN400Offices: async () => null,
  getI130Where: async () => [],
  getNetBacklog: async () => [],
  getPendingWorkPermitDays: async () => [],
  getI765Categories: async () => [],
  getOptQuarters,
  isOfficeRankedForm: (form: string) => form === "N-400" || form === "I-485",
}));
const getUscisPosted = vi.fn();
const getPostedHistory = vi.fn(async () => [] as [string, number][]);
vi.mock("@/lib/db/uscisPosted", () => ({ getUscisPosted, getPostedHistory, getPostedReadings: async () => ({ newest: null, readings: [] }), getPostedPair: async () => null }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/components/uscis/PremiumSample", () => ({ PremiumSample: () => null }));
// An async section of its own, which this renderer can't draw: its embed and its page wiring are held by embeds.test.tsx.
vi.mock("@/components/uscis/I140Queue", () => ({ I140Queue: () => <section id="queue" />, i140QueueFaqs: () => [{ q: "Q", a: "A" }] }));
vi.mock("@/components/consular/K1ReportedWaits", () => ({ K1ReportedWaits: () => null }));
const getUscisMonthly = vi.fn(async () => null as unknown);
const getWeeklyWaits = vi.hoisted(() => vi.fn(async () => null as unknown));
const getFiledMonths = vi.hoisted(() => vi.fn(async () => null as unknown));
const getMonthLines = vi.hoisted(() => vi.fn(async () => null as unknown));
const getFormPace = vi.hoisted(() => vi.fn(async () => null as unknown));
vi.mock("@/lib/db/uscisDecisions", () => ({ getWeeklyWaits, getFormPace, getFiledMonths, getMonthLines, getOpenOdds: async () => null, getTwoWeeks: async () => null, getFormDecisions: async () => null }));
vi.mock("@/lib/db/uscisMonthly", () => ({ getUscisMonthly }));
const getFormEditions = vi.hoisted(() => vi.fn(async () => null as unknown));
vi.mock("@/lib/db/formEditions", () => ({ getFormEditions }));
const getReportedSummary = vi.fn(async () => null as unknown);
vi.mock("@/lib/db/reportedSummary", () => ({ getStepChoices: vi.fn(async () => null), getCenterSummaries: async () => null, getStepPlaces: async () => null, howSoonHeld: async () => undefined, getReportedSummary, getFamilySummary: getReportedSummary }));
const getSampleMonths = vi.fn(async () => null as unknown);
vi.mock("@/lib/db/uscisSample", () => ({ getSampleMonths, getPremiumSpeed: async () => null, getSamplePremium: async () => null, getSampleSteps: async () => null, getSampleCenters: async () => null }));

const { default: UscisFormPage, generateMetadata: formMetadata } = await import("../page");
const { FORM_PAGES } = await import("@/lib/uscisForms");
const { default: MonthPage, generateMetadata, generateStaticParams, revalidate } = await import("../[month]/page");

const row = (form: string, subtype: string, office: string, posted: number, label: string, officeLabel: string) => ({
  form, subtype, office, posted, postedText: null, requestDate: null, label, officeLabel,
});
const POSTED = {
  published: "2026-10-19",
  postings: ["2026-10-19"],
  series: [],
  longestGapDays: 34,
  project: "https://github.com/jzebedee/uscis",
  newest: [
    row("I-765", "147-C9", "NBC", 12, "Based on a pending I-485 adjustment application [(c)(9)]", "National Benefits Center"),
    row("I-131", "141B-OTH", "SCD", 26.5, "Advance parole", "Service Center Operations (SCOPS)"),
  ],
};

const page = async (form: string) => {
  const { container } = render(await UscisFormPage({ params: Promise.resolve({ form }) }));
  // What a phone repeats under a row's name is left out: rows are read as their columns.
  container.querySelectorAll("[data-folded]").forEach((e) => e.remove());
  return (container.textContent ?? "").replace(/\s+/g, " ");
};

beforeEach(() => {
  getReportedSummary.mockReset();
  getReportedSummary.mockResolvedValue(null);
  getUscisMonthly.mockReset();
  getUscisMonthly.mockResolvedValue(null);
  getUscisPosted.mockReset();
  getPostedHistory.mockReset();
  getUscisPosted.mockResolvedValue(POSTED);
  getPostedHistory.mockResolvedValue([]);
  getSampleMonths.mockReset();
  getSampleMonths.mockResolvedValue(null);
});

describe("the note when USCIS stops on a form", () => {
  it("tops that form's page alone, and goes when the load stops", async () => {
    const forms = { "I-130": { kind: "stopped", since: "2026-12-15", through: "2026-12-18", days: 4, approved: 12, usual: 3_812, again: null } };
    getFormPace.mockResolvedValue({ as_of: new Date().toISOString().slice(0, 10), judged_to: "2026-12-18", forms });
    expect(await page("i-130")).toContain("I-130 approvals have almost stopped since December 15, 2026");
    expect(await page("i-129")).not.toContain("almost stopped");
    getFormPace.mockResolvedValue({ as_of: "2026-11-01", judged_to: "2026-10-28", forms });
    expect(await page("i-130")).not.toContain("almost stopped");
    getFormPace.mockResolvedValue(null);
  });
});

describe("the edition USCIS takes", () => {
  it("is on the form's page, from USCIS's list once it's newer, and the typed one when the read fails", async () => {
    const entry = { title: "", href: "", day: "2026-12-20", edition: "12/03/26", only_from: "2027-01-21", until: ["01/20/25"], until_prior: false, unread: false };
    getFormEditions.mockResolvedValueOnce({ read_on: "2026-12-21", forms: { "I-601": entry } });
    const text = await page("i-601");
    expect(text).toContain("From January 21, 2027, USCIS takes only the 12/03/26 edition. Until then the 01/20/25 edition also works.");
    expect(text).toContain("checked against USCIS's list of form updates on December 21, 2026");
    getFormEditions.mockRejectedValueOnce(new Error("busy"));
    const typed = await page("n-400");
    expect(typed).toContain("From January 19, 2027, USCIS takes only the 01/30/26 edition. Until then the 01/20/25 edition also works.");
    expect(typed).not.toContain("checked against");
  });
});

describe("what happened to a filing month", () => {
  const filed = {
    as_of: "2026-11-16", to: "2026-11-14", recent_days: 28,
    forms: {
      "I-130": { recent: { "2026-08": [120, 3], "2026-07": [100, 2], "2026-06": [100, 1], "2026-05": [100, 0], "2026-04": [100, 0], "2026-03": [100, 0], "2026-02": [100, 0], "2026-01": [100, 0] } },
      "I-129F": { months: [["2026-01", 2_476, 431, 12, 21, 2_012], ["2025-12", 2_824, 1_794, 125, 70, 835]], recent: { "2026-01": [311, 14], "2025-12": [426, 76] }, dated_within: 2, waits: [["2026-07", 1_141, 287]] },
    },
  };

  it("gives the I-129F its months, which the online sample leaves out, and its waits with why they start in July", async () => {
    getFiledMonths.mockResolvedValue(filed);
    const said = await page("i-129f");
    expect(said).toContain("In the 4 weeks to November 14, 2026, USCIS approved 737 of the I-129Fs we check. The most were filed in December 2025 (58%) and January 2026 (42%).");
    expect(said).toContain("I-129Fs filed in December 2025 are still waiting.");
    expect(said).toContain("which replaced the day it was approved");
    expect(said).toContain("We don't predict your approval date");
    expect(said).not.toContain("has no figures by filing month");
    getFiledMonths.mockResolvedValue(null);
  });

  it("says on the I-130's page that no single month is being decided, and predicts nothing", async () => {
    const g = (n: number) => ({ count: n, estimated: n, share: n / 1_000, low: n / 1_000, high: n / 1_000 });
    const groups = { approved: g(300), denied: g(20), withdrawn: g(10), closed: g(0), revoked: g(0), rfe: g(10), waiting: g(660) };
    getSampleMonths.mockResolvedValue({
      as_of: "2026-11-16",
      groups: Object.keys(groups),
      by_month: { "2026-01": { _whole: 1, _walked_share: 1, "I-130": { counted: 1_000, walked_cases: 1_000, drawn_cases: 0, rest_unknown: false, rest_share: null, groups } } },
    });
    getFiledMonths.mockResolvedValue(filed);
    const said = await page("i-130");
    expect(said).toContain("No single month is being decided. In the 4 weeks to November 14, 2026, the 820 I-130s we saw approved came from 8 filing months, and the largest, August 2026, was 15% of them, give or take");
    expect(said).toContain("We don't predict your approval date");
    getFiledMonths.mockResolvedValue(null);
  });
});

describe("how a filing month empties out", () => {
  const g = (share: number) => ({ count: 1_000 * share, estimated: 1_000 * share, share, low: share, high: share });
  const figure = { counted: 1_000, walked_cases: 1_000, drawn_cases: 0, rest_unknown: false, rest_share: null, groups: { approved: g(0.39), denied: g(0), withdrawn: g(0), closed: g(0), revoked: g(0), rfe: g(0.01), waiting: g(0.6) } };
  const sample = { as_of: "2027-01-12", groups: Object.keys(figure.groups), by_month: { "2026-03": { _whole: 1, _walked_share: 1, "I-485": figure, "I-130": figure } } };
  const rows = [["2025-03", 1_000, [360, 350]], ["2026-03", 1_000, [630, 610]]];

  it("has its own month picker on a form's page, and follows the I-130's", async () => {
    getSampleMonths.mockResolvedValue(sample);
    getMonthLines.mockResolvedValue({ weeks: ["2027-01-03", "2027-01-10"], forms: { "I-485": rows, "I-130": rows } });
    const i485 = render(await UscisFormPage({ params: Promise.resolve({ form: "i-485" }) })).container;
    expect(i485.querySelector("#still-waiting")!.textContent).toContain("61 of 100 filed in March 2026 are still waiting, 2 fewer than a week ago.");
    expect(i485.querySelectorAll("#still-waiting select")).toHaveLength(1);
    getFiledMonths.mockResolvedValue({ as_of: "2027-01-12", to: "2027-01-10", recent_days: 28, forms: { "I-130": { recent: { "2026-03": [100, 0] } }, "I-129F": { months: [], recent: {}, dated_within: 2, waits: [] } } });
    const i130 = render(await UscisFormPage({ params: Promise.resolve({ form: "i-130", month: "2026-03" }) })).container;
    expect(i130.querySelector("#still-waiting")).toBeNull();
    expect(i130.querySelector("#your-month")!.textContent).toContain("61 of 100 filed in March 2026 are still waiting");
    expect(i130.querySelectorAll("#your-month select")).toHaveLength(1);
    getFiledMonths.mockResolvedValue(null);
    getMonthLines.mockResolvedValue(null);
    expect(render(await UscisFormPage({ params: Promise.resolve({ form: "i-485" }) })).container.querySelector("#still-waiting")).toBeNull();
  });
});

describe("how much of USCIS's own total the months hold", () => {
  it("stands under the months' bars, with why the decisions have no such figure yet", async () => {
    const g = { count: 0, estimated: 0, share: 0, low: 0, high: 0 };
    const figure = { counted: 230, walked_cases: 230, drawn_cases: 0, rest_unknown: false, rest_share: null, groups: { approved: g, denied: g, withdrawn: g, closed: g, revoked: g, rfe: g, waiting: g } };
    const month = { _whole: 1, _walked_share: 1, "I-485": figure };
    getSampleMonths.mockResolvedValue({ as_of: "2026-12-24", groups: Object.keys(figure.groups), by_month: { "2026-07": month, "2026-08": month, "2026-09": month } });
    getUscisFormRows.mockResolvedValue([
      { fy: 2026, quarter: 4, quarterEnd: "2026-09-30", title: "Application to Register Permanent Residence (Employment)", received: 1_000, approved: 1, denied: 1, completed: 2, pending: 5, medianMonths: 6 },
    ] as never);
    const said = await page("i-485");
    expect(said).toContain("These months hold 69 of every 100 I-485s USCIS received: 690 of the 1,000 it reports for Jul to Sep 2026.");
    expect(said).toContain("We don't set our decisions beside USCIS's total yet.");
    getUscisFormRows.mockResolvedValue([]);
  });
});

describe("how long approvals had waited, week by week", () => {
  it("is on the form's page only while the form is in the document", async () => {
    getWeeklyWaits.mockResolvedValue({
      as_of: "2026-12-24", min_week: 100, soon_days: 21,
      forms: { "I-140": { from: "2026-12-14", newest: "2026-12-14", dated_within: 1, quarters: [[2026, 4, 42_814, 43_183, 1.3, 3.3]], weeks: [["2026-12-14", 3_688, 46, 41, 50, 0.43]] } },
    });
    const { container } = render(await UscisFormPage({ params: Promise.resolve({ form: "i-140" }) }));
    const part = container.querySelector("#approval-waits")!;
    expect(part.textContent).toContain("had waited a median of 46 days, give or take 5, since USCIS received them.");
    expect(part.textContent).toContain('3.6 months for "non Premium filed"');
    expect(part.querySelector('a[href="https://egov.uscis.gov/processing-times/historic-pt"]')).not.toBeNull();
    const other = render(await UscisFormPage({ params: Promise.resolve({ form: "i-129" }) }));
    expect(other.container.querySelector("#approval-waits")).toBeNull();
    getWeeklyWaits.mockResolvedValue(null);
  });
});

describe("the I-140's posted times when USCIS has posted again", () => {
  // Nov 20 2026: USCIS posted new times; the daily copies stopped at the Oct 19 posting, and our hand reading on
  // USCIS's page is newer. The page prints the reading, says why, and gives the copy back its place once it catches up.
  const withI140 = (posted: number) => ({
    ...POSTED,
    newest: [...POSTED.newest, row("I-140", "136A-E11", "SCD", posted, "Extraordinary ability (E11)", "Service Center Operations (SCOPS)")],
  });

  const quarter = { fy: 2026, quarter: 3, quarterEnd: "2026-06-30", title: "Immigrant Petition for Alien Workers",
    received: 30000, approved: 25000, denied: 2000, completed: 27000, pending: 80000, medianMonths: 4.1 };
  beforeEach(() => getUscisFormRows.mockResolvedValue([quarter] as never));
  afterEach(() => getUscisFormRows.mockResolvedValue([]));

  it("prints the figures read by hand, dated, when they're newer than the copy and differ", async () => {
    getUscisPosted.mockResolvedValue(withI140(1.5));
    const text = await page("i-140");
    expect(text).toContain("USCIS has posted since the October 19, 2026 posting our daily copy holds. These are the figures read on its page on");
    expect(text).toContain("Extraordinary ability (E11)");
    expect(text).not.toContain("1.5 months");
    expect(text).toContain("read there");
    expect(text).not.toContain("as copied each day by the open-source");
  });
});

describe("the row a pending I-485 waits on, first", () => {
  it("gives the (c)(9) work permit at the National Benefits Center, and how it moved in a year", async () => {
    getPostedHistory.mockResolvedValueOnce([
      ["2022-03-14", 5],
      ["2025-10-20", 9.5],
      ["2026-10-19", 12],
    ]);
    const text = await page("i-765");
    expect(getPostedHistory).toHaveBeenCalledWith("I-765", "147-C9", "NBC");
    expect(text).toContain(
      "For a work permit based on a pending I-485 (category (c)(9)), USCIS posts 12 months at the National Benefits Center as of its October 19, 2026 posting, up from 9.5 months in its October 20, 2025 posting. That's the time within which it decided 8 cases in 10. Every posting since March 14, 2022",
    );
  });

  it("gives advance parole on the I-131 page, and leaves the change out without a year of history", async () => {
    getPostedHistory.mockResolvedValueOnce([
      ["2026-05-04", 22],
      ["2026-10-19", 26.5],
    ]);
    const text = await page("i-131");
    expect(getPostedHistory).toHaveBeenCalledWith("I-131", "141B-OTH", "SCD");
    expect(text).toContain(
      "For advance parole, USCIS posts 26.5 months at Service Center Operations (SCOPS) as of its October 19, 2026 posting. That's the time",
    );
  });

  it("puts no such sentence on another form's page, and reads no history for it", async () => {
    const text = await page("i-485");
    expect(text).not.toContain("For a work permit based on");
    expect(text).not.toContain("For advance parole");
    expect(getPostedHistory).not.toHaveBeenCalled();
  });

  it("drops the sentence when USCIS's newest posting is too old to stand for now", async () => {
    getUscisPosted.mockResolvedValue({ ...POSTED, published: "2026-06-01", postings: ["2026-06-01"] });
    const text = await page("i-765");
    expect(text).not.toContain("For a work permit based on");
  });
});

const pt = (month: string, approved: number, denied: number, pending: number) => ({
  month, received: 17190, approved, denied, pending, pending_6mo: 155350, avg_months: 12.9,
});
const MONTHLY = {
  newest: "2026-09",
  months: ["2026-07", "2026-09"],
  missing: ["2026-08"],
  source: "USCIS",
  lines: [
    { form: "I-485", line: "Adjust Status (Employment)", basis: "Employment", points: [pt("2026-07", 12927, 1169, 269963), pt("2026-09", 8068, 1497, 278532)] },
    { form: "I-485", line: "Adjust Status (Family)", basis: "Family", points: [pt("2026-09", 26428, 5903, 609857)] },
  ],
};

describe("USCIS's monthly report to Congress, on a form it covers", () => {
  it("answers the newest month first, then lists each month, a month it doesn't list as its own row", async () => {
    getUscisMonthly.mockResolvedValue(MONTHLY);
    const text = await page("i-485");
    expect(text).toContain("Decided in September 2026");
    expect(text).toContain("employment-based I-485s: 8,068 approved and 1,497 denied (16%).");
    for (const figure of ["9,565", "278,532", "155,350"]) expect(text).toContain(figure);
    expect(text).toContain("Waiting over six months");
    // Too few months a year earlier to compare, and too few to draw: neither is shown.
    expect(text).not.toContain("a month it decided on average");
    expect(text).not.toContain("USCIS decided each month, approved and denied");
    expect(text).toContain("Each month, as USCIS reports it to Congress");
    expect(text).toContain("September 2026 17,190 8,068 1,497 16% 278,532 155,350 12.9");
    expect(text).toContain("August 2026 USCIS's data page doesn't list this month's report.");
    // Every basis in the newest month, the largest pile first.
    expect(text.indexOf("Family 17,190 26,428")).toBeGreaterThan(-1);
    expect(text.indexOf("Family 17,190")).toBeLessThan(text.indexOf("Employment 17,190"));
    expect(text).toContain("USCIS says it may differ from the processing times it posts");
  });

  it("sets the newest month against the year before, over the months USCIS reported (the N-400 drop, Nov 2026)", async () => {
    const months: string[] = [];
    for (let y = 2024; y <= 2026; y++) for (let m = 1; m <= 12; m++) months.push(`${y}-${String(m).padStart(2, "0")}`);
    const held = months.filter((m) => m >= "2024-11" && m <= "2026-09");
    getUscisMonthly.mockResolvedValue({
      newest: "2026-09", months: held, missing: [], source: "USCIS",
      lines: [{
        form: "N-400", line: "Application for Naturalization", basis: "",
        points: held.map((m) => (m === "2026-09" ? pt(m, 19187, 4227, 842677) : m === "2025-09" ? pt(m, 71181, 7198, 537769) : pt(m, 74000, 8000, 600000))),
      }],
    });
    const text = await page("n-400");
    expect(text).toContain("Decided in September 2026");
    expect(text).toContain("23,414");
    expect(text).toContain("N-400s: 19,187 approved and 4,227 denied (18%).");
    // Oct 2024 to Sep 2025: October 2024 isn't held, so 11 months count; (10 x 82,000 + 78,379) / 11 = 81,671.
    expect(text).toContain("Its 23,414 decisions were 29% of the 81,671 a month it decided on average from October 2024 to September 2025, over the 11 months it reported.");
    // Every month held is drawn, with its figures for a screen reader.
    expect(text).toContain("N-400s USCIS decided each month, approved and denied, from its monthly report to Congress");
    expect(text).toContain("November 2024 74,000 8,000");
    expect(text).toContain("842,677");
    expect(text).toContain("Against 537,769 a year earlier");
  });

  it("says nothing of it on a form the report doesn't cover", async () => {
    getUscisMonthly.mockResolvedValue(MONTHLY);
    const text = await page("i-140");
    expect(text).not.toContain("as USCIS reports it to Congress");
  });
});

describe("what people reported, on the pages of the forms they report", () => {
  const months = Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, "0")}`, n: 0, median: null }));
  const step = (id: string, label: string, group: string, median: number) => ({
    id, label, group, verified: false, n: 40, windowDays: 183, median, p25: median - 10, p75: median + 10,
    before: { median: median + 20, n: 30 }, allTime: 300, months,
  });
  const SUMMARY = {
    today: "2026-11-19",
    headline: { cases: 11220, heard: 2146, heardDays: 365, greenCards30: 34, i140s30: 20, perm30: 25 },
    steps: [step("i140-premium", "I-140 filed to decided, premium", "i140", 63), step("i485-gc", "I-485 filed to green card", "i485", 155)],
    waiting: { open: false, heardDays: 365, heard: 0, byStage: [], lines: [], unlisted: 0 },
    i140: [{ category: "EB-2 NIW", premium: "with filing", reported: 5, decidedAllTime: 9, windowDays: 183, decided: 5,
             approvedShare: 0.8, medianDays: 42, rfeShare: 0.2 }],
  };

  const quarter = { fy: 2026, quarter: 3, quarterEnd: "2026-06-30", title: "Immigrant Petition for Alien Workers",
    received: 30000, approved: 25000, denied: 2000, completed: 27000, pending: 80000, medianMonths: 4.1 };
  beforeEach(() => getUscisFormRows.mockResolvedValue([quarter] as never));
  afterEach(() => getUscisFormRows.mockResolvedValue([]));

  it("shows the I-140's recent figures by category and premium, its steps, and says nothing in it is checked", async () => {
    getReportedSummary.mockResolvedValue(SUMMARY);
    const text = await page("i-140");
    expect(getReportedSummary).toHaveBeenCalled();
    expect(text).toContain("What people reported about their own I-140s");
    expect(text).toContain("5 I-140s people reported themselves, 5 of them decided in the last 6 months");
    expect(text).toContain("Nothing here is checked");
    expect(text).toContain("EB-2 NIW, premium from filing");
    expect(text).toContain("42 days");
    expect(text).toContain("80% approved, 20% got an RFE or a NOID");
    expect(text).toContain("I-140 filed to decided, premium");
    expect(text).toContain("20 days faster than the 6 months before");
    expect(text).not.toContain("I-485 filed to green card");
  });

  it("draws the filing window by category and how long a denial took on the I-140's page", async () => {
    getReportedSummary.mockResolvedValue({
      ...SUMMARY,
      side: [step("cert-to-i140-eb2", "PERM certified to I-140 filed, EB-2", "side", 33), step("i140-denied-niw", "I-140 filed to denied, NIW", "side", 264)],
    });
    const text = await page("i-140");
    expect(text).toContain("PERM certified to I-140 filed, EB-2");
    expect(text).toContain("half done within 33 days");
    expect(text).toContain("I-140 filed to denied, NIW");
    expect(text).toContain("half done within 264 days");
  });

  it("shows the I-485's own steps on its page", async () => {
    getReportedSummary.mockResolvedValue(SUMMARY);
    const text = await page("i-485");
    expect(text).toContain("What people reported about their own I-485s");
    expect(text).toContain("I-485 filed to green card");
    expect(text).toContain("waited 155 days or less");
    expect(text).not.toContain("I-140 filed to decided, premium");
  });

  it("keeps the quarters in one section that both old addresses land in, the newest figures at its top", async () => {
    const { container } = render(await UscisFormPage({ params: Promise.resolve({ form: "i-140" }) }));
    const section = container.querySelector("section#median")!;
    expect(section.querySelector("#workload")).not.toBeNull();
    const line = section.querySelector("summary")!.textContent ?? "";
    expect(line).toContain("Half were decided within");
    expect(line).toContain("waiting at the end of");
  });

  it("draws the papers beside a case on their form's page, a thin one named with its count", async () => {
    const side = [
      step("opt-regular", "OPT work permit without premium, filed to approved", "side", 91),
      { ...step("opt-card", "OPT work permit approved to the card in hand", "side", 5), median: null },
      step("i539-visitor", "Visitor I-539, filed to approved", "side", 120),
    ];
    getReportedSummary.mockResolvedValue({ ...SUMMARY, side });
    const work = await page("i-765");
    expect(work).toContain("OPT work permit without premium, filed to approved");
    expect(work).toContain("Too few cases yet for a figure: 1 step");
    expect(work).toContain("the card in hand");
    expect(work).not.toContain("Visitor I-539");
    const stay = await page("i-539");
    expect(stay).toContain("Visitor I-539, filed to approved");
    expect(stay).toContain("From what people posted publicly");
    expect(stay).toContain("Filed an I-539? Add its days.");
  });

  it("gives OPT its own section on the I-765 page alone, from USCIS's counts by quarter", async () => {
    getOptQuarters.mockResolvedValue([{ quarterEnd: "2026-09-30", fy: 2026, quarter: 4, code: "C03B", received: 19448, approved: 49974, denied: 2434, pending: 37843 }]);
    const work = await page("i-765");
    expect(work).toContain("OPT and STEM OPT work permits");
    expect(work).toContain("37,843 for OPT after graduating");
    expect(await page("i-131")).not.toContain("OPT and STEM OPT work permits");
    getOptQuarters.mockResolvedValue([]);
  });

  it("lets a reader add their own dates right under people's reports, on every form people report (Dec 8 2026)", async () => {
    // A reader asked a group for regular I-140 dates; the page showed the figures but no way to add one's own.
    getReportedSummary.mockResolvedValue(SUMMARY);
    for (const slug of ["i-140", "i-485"]) {
      const text = await page(slug);
      expect(text, slug).toContain("Add your dates");
      expect(text, slug).toMatch(/Waiting on your I-\d+, or decided\? Add your dates/);
    }
  });

  it("offers a way to add an I-751, an N-400 or an I-129F where nobody has reported one", async () => {
    const none = (id: string, label: string) => ({ ...step(id, label, "side", 5), median: null });
    getReportedSummary.mockResolvedValue({ ...SUMMARY, side: [none("i751", "I-751, filed to approved"), none("n400", "N-400, filed to the oath"), none("i129f", "I-129F, filed to approved")] });
    for (const slug of ["i-751", "n-400", "i-129f"]) expect(await page(slug), slug).toContain("Add its days");
    expect(await page("i-129f")).toContain("Add it on your consulate's page");
  });

  it("reads nothing on the page of a form nobody reports", async () => {
    await page("i-360");
    expect(getReportedSummary).not.toHaveBeenCalled();
  });

  it("loses only its own section when the read fails", async () => {
    getReportedSummary.mockRejectedValue(new Error("connection reset"));
    const text = await page("i-140");
    expect(text).not.toContain("What people reported about their own I-140s");
    expect(text).toContain("Median months");
  });
});

describe("our USCIS sample's share approved, on the form pages", () => {
  const figure = (counted: number, share: number) => ({
    counted, walked_cases: 0, drawn_cases: counted, rest_unknown: false, rest_share: 1,
    groups: {
      approved: { count: Math.round(counted * share), estimated: 0, share, low: Math.max(0, share - 0.1), high: Math.min(1, share + 0.1) },
      denied: { count: 0, estimated: 0, share: 0, low: 0, high: 0.1 }, withdrawn: { count: 0, estimated: 0, share: 0, low: 0, high: 0.1 },
      closed: { count: 0, estimated: 0, share: 0, low: 0, high: 0.1 }, revoked: { count: 0, estimated: 0, share: 0, low: 0, high: 0.1 },
      rfe: { count: 0, estimated: 0, share: 0, low: 0, high: 0.1 }, waiting: { count: 0, estimated: 0, share: 0, low: 0, high: 1 },
    },
  });
  const SAMPLE = {
    as_of: "2026-11-25",
    groups: [],
    by_month: {
      "2026-08": { "I-824": figure(1, 0) },
      "2026-09": { "I-129": figure(43, 0.81), "I-824": figure(4, 0.5) },
      "2026-10": { "I-129": figure(913, 0.71), "I-824": figure(9, 0) },
      "2026-11": { "I-129": figure(14943, 0.38) },
    },
  };
  beforeEach(() => {
    getSampleMonths.mockReset();
    getSampleMonths.mockResolvedValue(SAMPLE);
  });

  it("answers how far USCIS has got first, then each ended month's bar with its count and range, and links the blocks", async () => {
    const { container } = render(await UscisFormPage({ params: Promise.resolve({ form: "i-129" }) }));
    const section = container.querySelector("#sample")!;
    const text = (section.textContent ?? "").replace(/\s+/g, " ");
    expect(section.querySelector("h2")?.textContent).toBe("How far USCIS has got with I-129s");
    expect(text).toContain("I-129s with IOE numbers filed in October 2026 are still waiting.");
    expect(text).toContain("71% approved");
    expect(text).toContain("of 913 cases checked. Approved: likely 61% to 81%.");
    expect(text).toContain("September 2026");
    expect(text).not.toContain("November 2026");
    expect([...section.querySelectorAll("[data-source-kind]")].map((f) => f.getAttribute("data-source-kind"))).toEqual(["measured", "measured"]);
    expect(text).toContain("Only I-129s with IOE numbers are in these months.");
    expect(text).toContain("as of November 25, 2026");
    expect(section.querySelector('a[href="/uscis-receipt-blocks"]')).not.toBeNull();
  });

  it("shows a form's few cases with their margin and count, never hiding them", async () => {
    const { container } = render(await UscisFormPage({ params: Promise.resolve({ form: "i-824" }) }));
    const text = (container.querySelector("#sample")?.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("of 9 cases checked. Approved: likely 0% to 10%.");
    expect(text).toContain("of 4 cases checked.");
    expect(text).toContain("of 1 case checked. Approved: likely 0% to 10%.");
    expect(text).toContain("No month has half its I-824s with IOE numbers decided yet, among months with 30 or more cases in our sample.");
  });

  it("shows nothing on a form the sample doesn't hold", async () => {
    const { container } = render(await UscisFormPage({ params: Promise.resolve({ form: "i-129f" }) }));
    expect(container.querySelector("#sample")).toBeNull();
  });

  it("loses only its own section when the sample can't be read", async () => {
    getSampleMonths.mockRejectedValue(new Error("db down"));
    const { container } = render(await UscisFormPage({ params: Promise.resolve({ form: "i-129" }) }));
    expect(container.querySelector("#sample")).toBeNull();
    expect(container.querySelector("h1")?.textContent).toBe("H-1B (I-129) processing time and case status");
  });

  it("gives each ended month a Share button and a row a link can land on, and marks none on the plain page", async () => {
    const { container, getAllByRole } = render(await UscisFormPage({ params: Promise.resolve({ form: "i-129" }) }));
    const section = container.querySelector("#sample")!;
    expect(getAllByRole("button", { name: /^Share / }).map((b) => b.textContent)).toEqual(["Share October 2026", "Share September 2026"]);
    expect(section.querySelector("#month-2026-10")).not.toBeNull();
    expect(section.querySelector("[data-marked]")).toBeNull();
    expect(section.textContent).not.toContain("The month you opened");
  });
});

describe("the I-129 page, titled for the H-1B", () => {
  const SCOPS = "Service Center Operations (SCOPS)";
  const h1b = (change: number, extension: number, abroad: number) => [
    row("I-129", "137-H1B1", "SCD", abroad, "H-1B - Specialty occupation - Visa to be issued abroad", SCOPS),
    row("I-129", "137-H1B2", "SCD", change, "H-1B - Specialty occupation - Change of status in the U.S.", SCOPS),
    row("I-129", "137-H1B3", "SCD", extension, "H-1B - Specialty occupation - Extension of stay in the U.S.", SCOPS),
    row("I-129", "137-L1", "SCD", 21.5, "L-1", SCOPS),
  ];
  const quarter = (q: number, quarterEnd: string, medianMonths: number) => ({ fy: 2026, quarter: q, quarterEnd, title: "Petition for a Nonimmigrant Worker", received: 160_000, approved: 120_000, denied: 5_000, completed: 125_000, pending: 200_000, medianMonths });
  beforeEach(() => getUscisFormRows.mockResolvedValue([quarter(3, "2026-06-30", 9.5), quarter(4, "2026-09-30", 3.5)] as never));
  afterEach(() => getUscisFormRows.mockResolvedValue([]));
  const open = async (params: Record<string, string> = {}) => render(await UscisFormPage({ params: Promise.resolve({ form: "i-129", ...params }) })).container;

  it("answers with the H-1B's posted times and premium's days, and names the median under them as every kind", async () => {
    getUscisPosted.mockResolvedValue({ ...POSTED, newest: h1b(6, 12, 16) });
    // The extension's year is read; the other two rows' failed reads cost only their own lines.
    const year: [string, number][] = [["2025-10-20", 7.5], ["2026-03-16", 9], ["2026-10-19", 12]];
    getPostedHistory.mockImplementation((async (_form: string, subtype: string) => {
      if (subtype === "137-H1B3") return year;
      throw new Error("busy");
    }) as never);
    const c = await open();
    expect(c.querySelector("[data-answer]")!.textContent).toBe("USCIS posts 6 months for an H-1B change of status, 12 for an extension and 16 for a visa issued abroad. Posted October 19, 2026.");
    const card = c.querySelector("[data-h1b-answer]")!;
    expect([...card.querySelectorAll("li")].map((li) => li.textContent!.replace(/\s+/g, " ").trim())).toEqual([
      "Change of status 6 months",
      expect.stringMatching(/^Extension of stay 12 months .*4\.5 months slower than a year ago$/),
      "Visa issued abroad 16 months",
    ]);
    expect(card.textContent).toContain("With premium processing 15 business days");
    // Whether the posted times count premium cases isn't ours to say.
    expect(card.textContent).not.toMatch(/without premium|regular processing/i);
    const median = c.querySelector("[data-form-answer]")!;
    expect(median.textContent).toContain("Every kind of I-129 together");
    expect(median.textContent).toContain("3.5 months");
    expect(card.compareDocumentPosition(median) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("goes back to the median when USCIS's posting is out of date or names no H-1B row", async () => {
    for (const doc of [{ ...POSTED, published: "2026-01-14", newest: h1b(6, 12, 16) }, POSTED, null]) {
      getUscisPosted.mockResolvedValue(doc);
        const c = await open();
      expect(c.querySelector("[data-h1b-answer]")).toBeNull();
      expect(c.querySelector("[data-answer]")!.textContent).toContain("USCIS decided half its I-129s within 3.5 months");
      cleanup();
    }
  });

  it("describes itself to a search with the same times, inside what a result shows", async () => {
    getUscisPosted.mockResolvedValue({ ...POSTED, newest: h1b(6, 12, 16) });
    const { description } = await formMetadata({ params: Promise.resolve({ form: "i-129" }) });
    expect(description).toBe("USCIS posts 6 months for an H-1B change of status, 12 for an extension and 16 for a visa issued abroad (October 19, 2026). Premium: 15 business days.");
    expect(description!.length).toBeLessThanOrEqual(155);
  });
});

describe("a shared receipt month's address, /uscis-processing-times/<form>/<month>", () => {
  const figure = (counted: number, approved: number) => ({
    counted, walked_cases: counted, drawn_cases: 0, rest_unknown: false, rest_share: null,
    groups: {
      approved: { count: approved, estimated: approved, share: approved / counted, low: approved / counted, high: approved / counted },
      denied: { count: 0, estimated: 0, share: 0, low: 0, high: 0 }, withdrawn: { count: 0, estimated: 0, share: 0, low: 0, high: 0 },
      closed: { count: 0, estimated: 0, share: 0, low: 0, high: 0 }, revoked: { count: 0, estimated: 0, share: 0, low: 0, high: 0 },
      rfe: { count: 0, estimated: 0, share: 0, low: 0, high: 0 },
      waiting: { count: counted - approved, estimated: counted - approved, share: (counted - approved) / counted, low: 0, high: 1 },
    },
  });
  const SAMPLE = {
    as_of: "2026-11-30",
    groups: [],
    by_month: {
      "2026-03": { _whole: 1, "I-765": figure(75185, 40695) },
      "2026-04": { _whole: 1, "I-765": figure(85754, 39824) },
      "2026-11": { _whole: 1, "I-765": figure(58221, 2599) },
    },
  };
  const params = (form: string, month: string) => ({ params: Promise.resolve({ form, month }) });
  beforeEach(() => {
    getSampleMonths.mockReset();
    getSampleMonths.mockResolvedValue(SAMPLE);
  });

  it("opens the form's own page with that month's row marked and named, and only that row", async () => {
    const { container } = render(await MonthPage(params("i-765", "2026-04")));
    // Headed by the month, the trail's last name (scripts/audit_headings.py).
    expect(container.querySelector("h1")?.textContent).toBe("I-765 cases filed in April 2026 (IOE numbers)");
    const marked = [...container.querySelectorAll("[data-marked]")];
    expect(marked.map((el) => el.id)).toEqual(["month-2026-04"]);
    expect(marked[0]!.textContent).toContain("The month you opened");
    expect(marked[0]!.textContent).toContain("46% approved");
    expect(container.querySelector("#month-2026-03")?.hasAttribute("data-marked")).toBe(false);
  });

  it("says the I-765's months count every kind of work permit, and gives the (c)(9) figure from the page's own posting", async () => {
    const { container } = render(await MonthPage(params("i-765", "2026-04")));
    const text = (container.querySelector("#sample")?.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("Every kind of work permit counts here: asylum, DACA, OPT, H-4, parole and a pending I-485. USCIS's status page doesn't show which.");
    // POSTED above: the (c)(9) row at the National Benefits Center, 12 months as of Oct 19 2026.
    expect(text).toContain("For I-765s filed with a pending I-485, USCIS posts 12 months at the National Benefits Center for 8 cases in 10.");
  });

  it("answers 404 for a month the sample holds no ended figure for, a month that isn't one, and a form without a page", async () => {
    for (const [form, month] of [["i-765", "2026-11"], ["i-765", "2025-01"], ["i-765", "2026-13"], ["i-999", "2026-04"], ["i-485", "2026-04"]]) {
      await expect(MonthPage(params(form!, month!)), `${form} ${month}`).rejects.toThrow("NOT_FOUND");
    }
  });

  it("is kept out of search, points at the form page, and its preview words carry no figure", async () => {
    const meta = await generateMetadata(params("i-765", "2026-04"));
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(meta.alternates?.canonical).toBe("/uscis-processing-times/i-765");
    expect(meta.openGraph?.url).toBe("/uscis-processing-times/i-765/2026-04");
    // No image of its own named here: the opengraph-image beside the page is the preview.
    expect((meta.openGraph as { images?: unknown }).images).toBeUndefined();
    expect(meta.title).toBe("I-765 cases filed in April 2026 (IOE)");
    const words = `${meta.description} ${(meta.openGraph as { title?: string }).title}`.replace(/I-765|April 2026/g, "");
    expect(words).not.toMatch(/\d/);
  });

  it("is built on a link's first visit and kept in the form page's window", () => {
    expect(generateStaticParams()).toEqual([]);
    expect(revalidate).toBe(604800);
  });
});

describe("a form USCIS posts a time for but gives no quarterly row", () => {
  // Dec 14 2026: the I-212 and eight others had posted times and no page, because the page needed workbook rows.
  const at = (form: string, subtype: string, office: string, posted: number | null, postedText: string | null, label: string, officeLabel: string) => ({
    form, subtype, office, posted, postedText, requestDate: "2022-08-31", label, officeLabel,
  });
  const reapply = "Permission to reapply for admission after deportation and removal";
  const POSTED_ONLY = {
    ...POSTED,
    newest: [
      ...POSTED.newest,
      at("I-212", "144B", "FOD", 45, "45 Months", reapply, "All Field Offices"),
      at("I-212", "144B", "SCD", 43.5, "43.5 Months", reapply, "Service Center Operations (SCOPS)"),
      at("I-600A", "134-A", "NBC", 10, "10 Months", "U.S. citizen who plans to adopt a foreign-born child", "National Benefits Center"),
      at("I-600A3", "134C", "NBC", 5, "5 Months", "Request for Action on Approved Form I-600A/I-600", "National Benefits Center"),
      ...["Des Moines IA", "Tucson AZ", "Kansas City MO", "Newark NJ", "Seattle WA"].map((office, i) =>
        at("N-600K", "161B", `O${i}`, [0.46, 3, 3.5, 79.5, null][i]!, ["2 Weeks", "3 Months", "3.5 Months", "79.5 Months", "See notes"][i]!, "Citizenship under section 322", office),
      ),
    ],
  };
  const answer = async (form: string) => {
    const { container } = render(await UscisFormPage({ params: Promise.resolve({ form }) }));
    const text = (container.textContent ?? "").replace(/\s+/g, " ");
    return { container, text, lead: (container.querySelector("[data-answer]")?.textContent ?? "").replace(/\s+/g, " ").trim() };
  };
  beforeEach(() => {
    getUscisFormRows.mockClear();
    getUscisPosted.mockResolvedValue(POSTED_ONLY);
  });

  it("opens on USCIS's posted time with its day, office by office, and reads no quarterly table", async () => {
    const { container, text, lead } = await answer("i-212");
    expect(lead).toBe("USCIS decided 8 in 10 I-212s within 43.5 to 45 months, by office, its October 19, 2026 posting says.");
    expect(lead.split(/\s+/).length).toBeLessThanOrEqual(25);
    expect(getUscisFormRows).not.toHaveBeenCalled();
    const posted = (container.querySelector("#posted")?.textContent ?? "").replace(/\s+/g, " ");
    expect(posted).toContain("All Field Offices. USCIS takes a question about a case it received before August 31, 2022");
    expect(posted).toContain("45 months");
    expect(posted).toContain("Service Center Operations (SCOPS)");
    expect(posted).toContain("43.5 months");
    // No empty chart, no "file hasn't arrived", no median that isn't there, and no figure typed as zero.
    expect(container.querySelector("#median")).toBeNull();
    expect(container.querySelector("#workload")).toBeNull();
    expect(text).not.toContain("quarterly figures will show here");
    expect(text).not.toContain("The median above");
    expect(text).not.toMatch(/(?<![\d.])0(?:\.0)? months/);
  });

  it("gives a supplement USCIS posts as a form of its own beside the form, and never opens on it", async () => {
    const { container, lead } = await answer("i-600a");
    expect(lead).toBe("USCIS decided 8 in 10 I-600As within 10 months, its October 19, 2026 posting says.");
    const posted = container.querySelector("#posted")?.textContent ?? "";
    expect(posted).toContain("Request for Action on Approved Form I-600A/I-600");
    expect(posted).toContain("5 months");
  });

  it("puts a category posted at many offices in one bar from the quickest to the slowest, every office listed, in USCIS's words", async () => {
    const { container, lead, text } = await answer("n-600k");
    expect(lead).toBe("USCIS decided 8 in 10 N-600Ks within 2 weeks to 79.5 months, by office, its October 19, 2026 posting says.");
    const posted = (container.querySelector("#posted")?.textContent ?? "").replace(/\s+/g, " ");
    expect(posted).toContain("The quickest and the slowest of 5 offices");
    expect(posted).toContain("Des Moines IA 2 weeks");
    expect(posted).toContain("Seattle WA See notes");
    expect(posted.indexOf("Des Moines IA")).toBeLessThan(posted.indexOf("Newark NJ"));
    expect(text).not.toMatch(/(?<![\d.])0(?:\.\d)? months/);
  });

  it("says nothing of a time when USCIS's newest posting is too old to stand for now", async () => {
    getUscisPosted.mockResolvedValue({ ...POSTED_ONLY, published: "2026-06-01", postings: ["2026-06-01"] });
    const { container, lead } = await answer("i-212");
    expect(lead).toBe("How long USCIS takes to decide the I-212, from its own figures.");
    expect(container.querySelector("#posted")).toBeNull();
  });

  it("names the posted time alone in its title, with no backlog it doesn't hold", async () => {
    const meta = await formMetadata({ params: Promise.resolve({ form: "i-212" }) });
    expect(meta.title).toBe("I-212 Processing Time: Return After Removal");
    expect(String(meta.description)).not.toMatch(/backlog|quarter/);
  });
});

describe("every form page's title and description fit a search result", () => {
  it("keeps each description within 155 characters and each title within 60 with the brand", async () => {
    for (const f of FORM_PAGES) {
      const meta = await formMetadata({ params: Promise.resolve({ form: f.slug }) });
      expect(String(meta.description).length, f.form).toBeLessThanOrEqual(155);
      expect(`${String(meta.title)} | PERM Tracker`.length, f.form).toBeLessThanOrEqual(60);
    }
  });
});
