import { describe, expect, it } from "vitest";

import { readApprovalsAsk } from "@convex/lib/telegramApprovals";
import { readLookupAnswer } from "@convex/lib/telegramLookup";
import type { FormDecisions } from "@/lib/decisionsOverTime";
import { approvalsAnswer } from "@/lib/telegramApprovals";
import type { FiledMonthsDoc } from "@/lib/filedMonths";
import type { FormPaceDoc } from "@/lib/formPace";
import type { SampleMonthsDoc } from "@/lib/uscisSample";
import { MOVE_KINDS, type DailyMovesDoc } from "@/lib/uscisMoves";
import type { MonthSoFarDoc } from "@/lib/uscisMonthPace";
import type { WeeklyWaitsDoc } from "@/lib/weeklyWaits";

const DOC: MonthSoFarDoc = {
  month: "2026-12",
  to: "2026-12-21",
  forms: { "I-485": { days: Array.from({ length: 21 }, () => [50, 5] as [number, number]), filed: { "2025-11": 500, "2026-01": 300, "2026-06": 200, "2024-02": 50 }, undated: 0 } },
  before: null,
};
const held = (form: string, official: boolean): FormDecisions => ({
  form,
  days: { from: "2026-12-01", to: "2026-12-21", days: Array.from({ length: 21 }, () => [50, 5] as const) },
  official: official ? { months: [{ month: "2026-09", decided: [900, 90] }, { month: "2026-10", decided: [1000, 100] }] } : null,
});
const answer = async (words: string, over: { doc?: MonthSoFarDoc | null; official?: boolean; waits?: WeeklyWaitsDoc; pace?: FormPaceDoc; filed?: FiledMonthsDoc; moves?: DailyMovesDoc; sample?: SampleMonthsDoc } = {}) => {
  const got = await approvalsAnswer(readApprovalsAsk(words, "2026-12-22")!, {
    month: async () => (over.doc === undefined ? DOC : over.doc),
    decisions: async (form) => held(form, over.official ?? true),
    waits: async () => over.waits ?? null,
    pace: async () => over.pace ?? null,
    filed: async () => ({ doc: over.filed ?? null, sample: over.sample ?? null }),
    moves: async () => over.moves ?? null,
    today: "2026-12-22",
  });
  // Every answer passes the check Convex makes before it sends.
  expect(readLookupAnswer({ answer: got })).toEqual(got);
  return got;
};

describe("what the bot says USCIS is approving", () => {
  it("gives this month's count and the filing months it came from, with the page's section", async () => {
    const got = await answer("which I-485s are being approved this month?");
    expect(got.title).toBe("I-485 approvals in December 2026");
    expect(got.lines.slice(0, 3)).toEqual([
      "USCIS approved at least 1,050 I-485s in December 2026, counted through December 21, 2026.",
      expect.stringMatching(/^The most were filed in November 2025 \(4\d(\.\d)?%\), January 2026 \(2\d(\.\d)?%\) and June 2026 \(19(\.\d)?%\)\.$/),
      expect.stringMatching(/^Half of them were filed in November 2025 or later\. /),
    ]);
    expect(got.link.path).toBe("/uscis-decisions/i-485#whose-turn");
  });

  it("says how long the newest week's approvals had waited, for the current month alone", async () => {
    const waits: WeeklyWaitsDoc = { as_of: "2026-12-21", min_week: 100, soon_days: 21, forms: { "I-485": { from: "2026-12-07", newest: "2026-12-14", dated_within: 1, quarters: [], weeks: [["2026-12-07", 200, 230, 220, 240, 0], ["2026-12-14", 200, 210, 200, 220, 0]] } } };
    const said = "I-485s approved in the week of December 14, 2026 had typically waited 210 days, give or take 10, since USCIS received them. The week before, it was 230 days, give or take 10.";
    expect((await answer("I-485", { waits })).lines).toContain(said);
    expect((await answer("I-485 October", { waits })).lines).not.toContain(said);
  });

  it("answers the I-129F from its filing months, or the one month asked about", async () => {
    const filed: FiledMonthsDoc = {
      as_of: "2026-12-24", to: "2026-12-19", recent_days: 28,
      forms: { "I-130": { recent: {} }, "I-129F": { months: [["2025-12", 2_824, 1_794, 125, 70, 835]], recent: { "2025-12": [426, 76] }, dated_within: 2, waits: [["2026-12", 1_269, 363]] } },
    };
    const now = await answer("I-129F", { filed });
    expect(now.lines[0]).toBe("In the 4 weeks to December 19, 2026, USCIS approved 426 of the I-129Fs we check. The most were filed in December 2025 (100%). Each share is give or take up to 0.9 points.");
    expect(now.lines[1]).toBe("The I-129Fs approved in December 2026 (to Dec 19) had waited 363 days or less for half of them, over 1,269 approvals.");
    expect(now.link!.path).toBe("/uscis-processing-times/i-129f#your-month");
    expect((await answer("I-129F filed in December 2025", { filed })).lines[0]).toContain("1,794 (64%) were approved");
  });

  it("says what USCIS did by kind on the finished days, and leaves it out of a question on filing months", async () => {
    const kinds = MOVE_KINDS.map((k) => k.key);
    const day = kinds.map((k) => (k === "approved" ? 100 : k === "paper" ? 20 : 0));
    const moves: DailyMovesDoc = { from: "2026-12-01", to: "2026-12-21", settled: "2026-12-19", kinds, forms: { "I-485": Array.from({ length: 21 }, () => day) } };
    const paper = "status changes were paperwork only: USCIS moved a file or reworded a status, and nothing happened in the case.";
    expect((await answer("I-485", { moves })).lines).toContain(`From Dec 13 to Dec 19, 2026, the receipts we check showed 700 steps in I-485 cases: 700 approved. Another 140 ${paper}`);
    expect((await answer("I-485 December 1 to December 3", { moves })).lines).toContain(`From Dec 1 to Dec 3, 2026, the receipts we check showed 300 steps in I-485 cases: 300 approved. Another 60 ${paper}`);
    expect((await answer("which I-485s are being approved this month?", { moves })).lines.join(" ")).not.toContain("paperwork");
    expect((await answer("I-485 October", { moves })).lines.join(" ")).not.toContain("paperwork");
  });

  it("still passes Convex's check with every part at once and every kind in the hundreds of thousands", async () => {
    const kinds = MOVE_KINDS.map((k) => k.key);
    const forms = { "I-130": Array.from({ length: 21 }, () => kinds.map(() => 99_999)) };
    const months = Object.fromEntries(Array.from({ length: 90 }, (_, i) => [`${2019 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, [9_000, 9_000]])) as Record<string, [number, number]>;
    const g = (share: number) => ({ count: share * 50_000, estimated: share * 50_000, share, low: share, high: share });
    const groups = { approved: g(0.47), denied: g(0.01), withdrawn: g(0.01), closed: g(0), revoked: g(0), rfe: g(0.01), waiting: g(0.5) };
    const figure = { counted: 50_000, walked_cases: 0, drawn_cases: 50_000, rest_unknown: false, rest_share: null, groups };
    const everything = {
      sample: { as_of: "2026-12-24", groups: Object.keys(groups), by_month: { "2025-05": { _whole: 0, _walked_share: 0, "I-130": figure } } } as unknown as SampleMonthsDoc,
      doc: { ...DOC, forms: { "I-130": DOC.forms["I-485"]! } },
      moves: { from: "2026-12-01", to: "2026-12-21", settled: "2026-12-19", kinds, forms } as DailyMovesDoc,
      pace: { as_of: "2026-12-21", judged_to: "2026-12-18", forms: { "I-130": { kind: "stopped", since: "2026-12-15", through: "2026-12-18", days: 4, approved: 12, usual: 3_812, again: null } } } as FormPaceDoc,
      waits: { as_of: "2026-12-21", min_week: 100, soon_days: 21, forms: { "I-130": { from: "2026-12-07", newest: "2026-12-14", dated_within: 1, quarters: [], weeks: [["2026-12-07", 200, 230, 220, 240, 0], ["2026-12-14", 200, 210, 200, 220, 0]] } } } as WeeklyWaitsDoc,
      filed: { as_of: "2026-12-24", to: "2026-12-19", recent_days: 28, forms: { "I-130": { recent: months }, "I-129F": { months: [], recent: {}, dated_within: 2, waits: [] } } } as FiledMonthsDoc,
    };
    expect((await answer("I-130", everything)).lines.join(" ")).toMatch(/No single month is being decided.*paperwork only/);
    expect((await answer("I-130 filed in May 2025", everything)).lines.join(" ")).toContain("We checked 50,000 I-130s filed in May 2025.");
  });

  it("opens on the note when USCIS has stopped on the form, for now alone", async () => {
    const pace: FormPaceDoc = { as_of: "2026-12-21", judged_to: "2026-12-18", forms: { "I-485": { kind: "stopped", since: "2026-12-15", through: "2026-12-18", days: 4, approved: 12, usual: 3_812, again: null } } };
    const said = "I-485 approvals have almost stopped since December 15, 2026. In the 4 working days from December 15, 2026 to December 18, 2026, the receipts we check show 12 I-485s approved. Those days usually bring about 3,800. The days since are still being counted.";
    expect((await answer("I-485", { pace })).lines[0]).toBe(said);
    expect((await answer("I-485 October", { pace })).lines).not.toContain(said);
  });

  it("counts the filing month asked about, and says when none were", async () => {
    expect((await answer("I-485 filed in November 2025")).lines[1]).toMatch(/^At least 500 of them \(4\d(\.\d)?%\) were filed in November 2025\.$/);
    expect((await answer("I-485 filed in March 2026")).lines[1]).toBe("None of the ones we counted were filed in March 2026.");
  });

  it("answers another month from USCIS's report and says the split by filing month is this month's", async () => {
    const got = await answer("which I-485s were approved in October?");
    expect(got.title).toBe("I-485 approvals in October 2026");
    expect(got.lines).toEqual([
      "USCIS's own report has 1,000 approved and 100 denied in October 2026, paper cases included.",
      "We split approvals by filing month for December 2026 only. Half of that month's were filed in November 2025 or later.",
    ]);
    expect(got.link.path).toBe("/uscis-decisions/i-485#any-time");
  });

  it("answers a form with no page of its own by our count, and says where that starts", async () => {
    const got = await answer("I-360", { official: false });
    expect(got.title).toBe("I-360 approvals in December 2026");
    expect(got.lines[0]).toMatch(/^We counted 1,050 approved and 105 denied from December 1, 2026 to December 21, 2026/);
    expect((await answer("I-360 October", { official: false })).lines).toEqual([
      "No count covers I-360 decisions in October 2026.",
      "Our daily count starts December 1, 2026, and USCIS's monthly report doesn't cover the I-360.",
    ]);
  });

  it("says a form has no count yet, with the page itself", async () => {
    const got = await approvalsAnswer(readApprovalsAsk("I-140 October", "2026-12-22")!, { month: async () => DOC, decisions: async (form) => ({ form, days: null, official: null }), waits: async () => null });
    expect(got.lines).toEqual(["We don't have a count of I-140 decisions for that time yet."]);
    expect(got.link.path).toBe("/uscis-decisions/i-140");
  });

  it("says a new month has too few to count, and fails when the month can't be read", async () => {
    const early = { ...DOC, month: "2027-01", to: "2027-01-02", forms: {} };
    expect((await answer("I-485", { doc: early })).lines[0]).toBe("The month has just begun, so there are too few approvals to count yet.");
    await expect(answer("I-485", { doc: null })).rejects.toThrow();
  });
});
