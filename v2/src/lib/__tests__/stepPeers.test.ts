import { I485_KINDS_LINE } from "@/lib/i485Kinds";
import { describe, expect, it } from "vitest";

import { petitionPostedKey, petitionPostedRow } from "../caseInquiry";
import type { StepFiguresPayload } from "../caseStepEstimates";
import {
  MARKS,
  aheadDays,
  barWords,
  besideWords,
  compareStep,
  finishedTogether,
  monthStanding,
  paceDetail,
  paceWords,
  standingIn,
  type PeerCase,
  type PeerCell,
  type StepPeersPayload,
} from "../stepPeers";

/** A group of `n` whose days at the marks are the marks themselves, moved by `add`: half by day 50 + add. */
const cell = (n: number, add = 0, bars?: number[]): PeerCell => [n, MARKS.map((m) => m + add), ...(bars ? [bars] : [])] as unknown as PeerCell;

const TODAY = "2026-12-26";
const PEERS: StepPeersPayload = {
  today: TODAY,
  steps: {
    "i485-gc": {
      "": { r6: cell(1309, 100, [50, 10, 20, 30]), "2026q4": cell(540, 90), "2026": cell(2554, 95), "2024": cell(102, 200) },
      "office:SFV": { r6: cell(88, 40), "2026": cell(150, 45) },
      "office:SFV|category:niw": { "2026": cell(24, 10) },
      "category:niw": { r6: cell(300, 60) },
      "category:eb2|country:india": { "2026": cell(31, 400) },
      "country:india": { r6: cell(40, 500) },
    },
    "i485-bio": { "": { r6: cell(819, 0) } },
    "i140-regular-niw": { "": { r24: cell(26, 300) } },
    "nvc-interview": { "post:ciudad-juarez": { r6: cell(60, 20) } },
  },
  dol: {
    perm: {
      through: "2026-12-24",
      filed: { "2025-02": cell(9000, 400) },
      decided: { "2026-10": cell(8000, 420), "2026-11": cell(7000, 430) },
      now: { m: "2026-11", bars: [30, 5, 6, 7] },
    },
    pwd: { through: "2026-09-30", filed: {}, decided: { "2026-09": cell(6000, 90) }, now: { m: "2026-09", bars: [30, 1, 2] } },
  },
  recruitment: { from: "2024-05", to: "2025-04", groups: { "": { cell: cell(110000, 70), certified: 95000, denied: 5000 }, TX: { cell: cell(11000, 65), certified: 9800, denied: 200 } } },
  premium: { cell: cell(400, -10), from: "2026-11-16", to: "2026-12-13" },
};
/** USCIS posts nothing here that contradicts anyone: the rule that holds reports against it has its own tests below. */
const FIGURES = { steps: { i485: { official: null, community: null }, ead: { official: null, community: null }, ap: { official: null, community: null } } } as unknown as StepFiguresPayload;
const go = (step: Parameters<typeof compareStep>[0], when: Parameters<typeof compareStep>[1], c: PeerCase) => compareStep(step, when, c, PEERS, FIGURES, TODAY);

describe("who a step is set beside", () => {
  it("takes the closest group with enough people, then the time closest to the person's own", () => {
    const base = { i485FilingDate: "2026-06-01", i485ApprovalDate: "2026-11-10", i485FieldOffice: "SFV" };
    expect(go("adjustment", "done", { ...base, ebCategory: "EB-2-NIW" })).toMatchObject({ n: 24, who: "people whose NIW I-485 was approved at San Fernando Valley", time: "in 2026" });
    expect(go("adjustment", "done", { ...base, ebCategory: "EB-3-skilled" })).toMatchObject({ n: 88, time: "in the last 6 months" });
    expect(go("adjustment", "done", { ...base, i485FieldOffice: null, ebCategory: "EB-3-skilled" })).toMatchObject({ n: 540, time: "in October to December 2026" });
  });

  it("puts a country with its own bulletin line before the office, by birth or by the country it's charged to", () => {
    const c = { i485FilingDate: "2026-06-01", i485ApprovalDate: "2026-11-10", i485FieldOffice: "SFV", ebCategory: "EB-2", countryOfBirth: "IN" };
    expect(go("adjustment", "done", c)).toMatchObject({ n: 31, who: "people in India's line whose EB-2 I-485 was approved" });
    expect(go("adjustment", "done", { ...c, ebCategory: "EB-3-skilled" })).toMatchObject({ n: 40 });
    expect(go("adjustment", "done", { ...c, chargeabilityCountry: "NP" })).toMatchObject({ n: 88 });
  });

  it("compares a step finished years ago with that year, never with now", () => {
    expect(go("adjustment", "done", { i485FilingDate: "2023-06-01", i485ApprovalDate: "2024-08-01" })).toMatchObject({ n: 102, time: "in 2024" });
    expect(go("adjustment", "done", { i485FilingDate: "2021-06-01", i485ApprovalDate: "2022-08-01" })).toBeNull();
  });

  it("sets a finished PERM beside everyone who filed the same month, else beside the month DOL decided it", () => {
    expect(go("perm", "done", { eta9089FilingDate: "2025-02-10", eta9089CertificationDate: "2026-07-01" })).toMatchObject({ n: 9000, time: "in February 2025", source: "dol" });
    expect(go("perm", "done", { eta9089FilingDate: "2025-08-10", eta9089CertificationDate: "2026-10-05" })).toMatchObject({ n: 8000, time: "in October 2026" });
    // Decided after DOL's newest whole month: that month stands in for it.
    expect(go("perm", "done", { eta9089FilingDate: "2025-08-10", eta9089DenialDate: "2026-12-05" })).toMatchObject({ n: 7000, time: "in November 2026" });
    expect(go("perm", "done", { eta9089FilingDate: "2019-01-10", eta9089CertificationDate: "2019-05-05" })).toBeNull();
  });

  describe("recruitment", () => {
    const began = { jobOrderStartDate: "2026-12-07", sundayAdFirstDate: "2026-12-13", noticeOfFilingStartDate: "2026-12-01" } as PeerCase;

    it("counts from the first step DOL's form lists, beside the worksite's state or the whole country, and says which", () => {
      const c = go("recruitment", "now", began)!;
      expect(c).toMatchObject({ n: 110000, source: "dol", you: { days: 19 }, outcome: "DOL certified 95% of the ones it decided." });
      expect(besideWords(c)).toBe("Compared with PERMs across the country whose recruitment began from May 2024 to April 2025 (110,000 cases).");
      expect(c.counted).toMatch(/No state is saved for this job, so this is the whole country\.$/);
      expect(besideWords(go("recruitment", "now", { ...began, jobOrderState: "TX" })!)).toBe("Compared with PERMs for jobs in Texas whose recruitment began from May 2024 to April 2025 (11,000 cases).");
      expect(go("recruitment", "now", { ...began, jobOrderState: "WY" })).toMatchObject({ n: 110000, counted: expect.stringMatching(/Too few cases in Wyoming to count on their own, so this is the whole country\.$/) });
      expect(barWords(c, "own")).toBe("Half filed within 120 days of the first step. You're on day 19.");
      expect(barWords(c, "firm")).toBe("Half filed within 120 days of the first step. This case is on day 19.");
      expect(c.bar).toMatchObject({ started: "2026-12-07", from: "2027-03-12", likely: "2027-04-06", to: "2027-05-01" });
    });

    it("runs to the filing, and says nothing before the groups are built or past the last day to file", () => {
      expect(go("recruitment", "done", { jobOrderStartDate: "2025-03-03", eta9089FilingDate: "2025-07-01", jobOrderState: "TX" } as PeerCase)).toMatchObject({ n: 11000, you: { days: 120 }, counted: expect.stringContaining("Counted from the first recruitment step to the day the PERM was filed."), bar: { markedAs: "Filed" } });
      expect(go("recruitment", "done", { jobOrderStartDate: "2025-03-03" } as PeerCase)).toBeNull();
      expect(go("recruitment", "now", { ...began, jobOrderStartDate: "2026-03-02", sundayAdFirstDate: "2026-03-08" } as PeerCase)).toBeNull();
      expect(compareStep("recruitment", "now", began, { ...PEERS, recruitment: null }, null, TODAY)).toBeNull();
      // The wage ended before the first step, so there's no PERM to file on it.
      expect(go("recruitment", "now", { ...began, pwdDeterminationDate: "2026-02-02", pwdExpirationDate: "2026-06-30" } as PeerCase)).toBeNull();
      expect(go("recruitment", "ahead", {})).toMatchObject({ n: 110000, you: null });
    });
  });

  it("times a premium petition on its own clock, from the premium request when that came later", () => {
    const c = { i140FilingDate: "2026-03-02", i140ApprovalDate: "2026-12-11", ebCategory: "EB-3-skilled", i140PremiumProcessing: true };
    expect(go("petition", "done", { ...c, i140I907ReceivedDate: "2026-12-01" })).toMatchObject({ unit: "business day", source: "sample", you: { days: 8 }, counted: expect.stringContaining("premium request") });
    // The count holds the newest weeks alone.
    expect(go("petition", "done", { ...c, i140FilingDate: "2025-03-03", i140ApprovalDate: "2025-03-20" })).toBeNull();
    expect(go("petition", "now", { i140FilingDate: "2026-03-02", ebCategory: "EB-2-NIW" })).toMatchObject({ n: 26, unit: "day", time: "in the last 12 months" });
    expect(go("petition", "ahead", { ebCategory: "EB-5" })).toBeNull();
  });

  it("says nothing without both days, with days in the wrong order, or for a wait that already ended", () => {
    expect(go("adjustment", "done", { i485FilingDate: "2026-06-01" })).toBeNull();
    expect(go("adjustment", "done", { i485FilingDate: "2026-11-10", i485ApprovalDate: "2026-06-01" })).toBeNull();
    expect(go("consulate", "now", { consularPost: "ciudad-juarez", nvcDocumentarilyCompleteDate: "2026-06-01", consularInterviewDate: "2026-11-01" })).toBeNull();
    expect(go("consulate", "now", { consularPost: "ciudad-juarez", nvcDocumentarilyCompleteDate: "2026-06-01" })).toMatchObject({ who: "people who had their visa interview at Ciudad Juarez" });
    expect(go("consulate", "now", { consularPost: "london", nvcDocumentarilyCompleteDate: "2026-06-01" })).toBeNull();
    expect(compareStep("perm", "now", { eta9089FilingDate: "2026-02-02" }, null, FIGURES, TODAY)).toBeNull();
  });
});

describe("where the person's days fall", () => {
  it("never says more people than the marks prove", () => {
    const g = cell(100);
    expect(standingIn(g, 9)).toMatchObject({ pace: "quick", tenths: { of10: 9, side: "longer" }, gap: -41 });
    // On a mark, the people at that mark took exactly as long: only the next one up proves more.
    expect(standingIn(g, 10)).toMatchObject({ pace: "quick", tenths: { of10: 8, side: "longer" } });
    expect(standingIn(g, 45)).toMatchObject({ pace: "usual", tenths: null });
    expect(standingIn(g, 50)).toMatchObject({ pace: "usual", tenths: null, gap: 0 });
    expect(standingIn(g, 72)).toMatchObject({ pace: "usual", tenths: { of10: 7, side: "shorter" } });
    expect(standingIn(g, 90)).toMatchObject({ pace: "slow", tenths: { of10: 8, side: "shorter" } });
    expect(standingIn(g, 400)).toMatchObject({ pace: "slow", tenths: { of10: 9, side: "shorter" } });
  });

  it("agrees with a plain count over real people", () => {
    const people = Array.from({ length: 237 }, (_, i) => (i * 37) % 200);
    const sorted = [...people].sort((a, b) => a - b);
    const g: PeerCell = [people.length, MARKS.map((m) => sorted[Math.ceil((m * sorted.length) / 100) - 1]!)];
    for (let d = 0; d < 210; d++) {
      const s = standingIn(g, d);
      if (!s.tenths) continue;
      const share = people.filter((p) => (s.tenths!.side === "longer" ? p > d : p < d)).length / people.length;
      expect(share).toBeGreaterThanOrEqual(s.tenths.of10 / 10);
    }
  });

  it("reads as an answer in each tense", () => {
    const done = go("perm", "done", { eta9089FilingDate: "2025-02-10", eta9089CertificationDate: "2026-04-01" })!;
    expect([paceWords(done), paceDetail(done)]).toEqual(["Faster than most", "35 days faster than the typical wait, and faster than 8 in 10."]);
    expect(besideWords(done)).toBe("Compared with everyone whose PERM was filed in February 2025 (9,000 cases).");
    const now = go("adjustment", "now", { i485FilingDate: "2026-08-20" })!;
    expect(now.bars?.bars.find((b) => b.you)?.from).toBe(100);
    expect([paceWords(now), paceDetail(now)]).toEqual(["Still within the usual wait", "Of the people already done, 7 in 10 waited longer than you have so far."]);
    const ahead = go("adjustment", "ahead", {})!;
    expect([paceWords(ahead), paceDetail(ahead)]).toEqual(["Usually about 150 days", null]);
  });
});

it("goes by the people who filed the same month once most of them have an answer", () => {
  const now = go("perm", "now", { eta9089FilingDate: "2026-01-06" })!;
  const month = (share: number) => ({ who: "PERMs filed in January 2026", share, counted: 1000, whole: true });
  expect(now.you?.pace).toBe("quick");
  expect(paceWords(now, month(0.1))).toBe("Still within the usual wait");
  expect([paceWords(now, month(0.98)), paceDetail(now, month(0.98))]).toEqual(["Longer than most so far", "98% of the PERMs filed in January 2026 have an answer."]);
});

it("adds up only finished steps counted in days, and needs two", () => {
  const perm = go("perm", "done", { eta9089FilingDate: "2025-02-10", eta9089CertificationDate: "2026-04-01" });
  const i485 = go("adjustment", "done", { i485FilingDate: "2026-06-01", i485ApprovalDate: "2026-11-10" });
  expect(finishedTogether([perm, null, i485])).toEqual({ steps: 2, days: 415 + 162, typical: 450 + 140 });
  expect(finishedTogether([perm, go("adjustment", "ahead", {})])).toBeNull();
});

it("dates a step ahead only from likely days still to come", () => {
  const ahead = go("adjustment", "ahead", {})!;
  expect(aheadDays(ahead, { from: "2026-12-20", to: "2027-01-10" }, TODAY)).toEqual({ from: "2027-05-25", to: "2027-06-09" });
  expect(aheadDays(ahead, { from: "2026-10-20", to: "2026-11-10" }, TODAY)).toBeNull();
});

it("reads the filing month's share for the case's own form", () => {
  const corpus = { backlog: [{ month: "2025-11", total: 10000, decided: 2500, pending: 7500 }] } as never;
  expect(monthStanding("perm", { eta9089FilingDate: "2025-11-04" }, { corpus, figures: null })).toEqual({ who: "PERMs filed in November 2025", share: 0.25, approved: null, counted: 10000, whole: true });
  expect(monthStanding("perm", { eta9089FilingDate: "2025-10-04" }, { corpus, figures: null })).toBeNull();
  // Our sample's month: an answer is an approval or a denial, and an answer kept from before the open share was sent says nothing.
  const sampled = (open?: number) => ({ steps: { i485: { measured: { asOf: "2026-12-25", months: [{ month: "2026-06", counted: 38248, share: 0.32, low: 0.31, high: 0.33, open }] } } } }) as never;
  expect(monthStanding("adjustment", { i485FilingDate: "2026-06-22" }, { figures: sampled(0.6) })).toEqual({ who: "I-485s with IOE numbers filed in June 2026", share: 0.4, approved: 0.32, counted: 38248, whole: false, note: I485_KINDS_LINE });
  expect(monthStanding("adjustment", { i485FilingDate: "2026-06-22" }, { figures: sampled() })).toBeNull();
});

describe("people's reports held against USCIS's posted time", () => {
  const months = (min: number, max: number) => ({ min, max, postedOn: "2026-12-15", where: "field offices" });
  const cellOf = (p90: number): PeerCell => [100, MARKS.map((m) => Math.round((m / 90) * p90))] as unknown as PeerCell;
  const peers = (id: string, groups: Record<string, number>): StepPeersPayload => ({ ...PEERS, steps: { [id]: Object.fromEntries(Object.entries(groups).map(([k, p90]) => [k, { r6: cellOf(p90) }])) } });
  const figures = (f: object) => ({ ...FIGURES, ...f }) as unknown as StepFiguresPayload;
  const family = { caseBasis: "family", familyCategory: "IR" } as unknown as PeerCase;

  it("never sets a family petition beside reports USCIS's quickest time rules out, or one whose time isn't known", () => {
    const reports = peers("i130", { "": 505 });
    const c = { ...family, i130FilingDate: "2026-02-01" };
    const key = petitionPostedKey(petitionPostedRow(c as never)!);
    // A posted time the reports agree with lets them speak, so the refusals below are the rule's own.
    expect(compareStep("petition", "now", c, reports, figures({ petitions: { [key]: months(12, 16) } }), TODAY)).toMatchObject({ p90: 505 });
    for (const f of [figures({ petitions: { [key]: months(27.5, 50.5) } }), figures({}), null]) {
      expect(compareStep("petition", "now", c, reports, f, TODAY)).toBeNull();
      expect(compareStep("petition", "ahead", c, reports, f, TODAY)).toBeNull();
    }
  });

  it("passes over an office's own people when that office's time contradicts them, and never says a slow office is quick", () => {
    const reports = peers("i485-gc", { "": 464, "office:SFV": 200 });
    const c = { ...family, i485FilingDate: "2026-02-01", i485FieldOffice: "SFV" };
    const at = (min: number) => compareStep("adjustment", "now", c, reports, figures({ i485Posted: { "131A-FAM": months(10, 35.5), "131A-FAM|SFV": months(min, min) } }), TODAY);
    expect(at(6)).toMatchObject({ p90: 200 });
    // 12 months rules out the office's people and leaves everyone's; 20 months rules out both.
    expect(at(12)).toMatchObject({ p90: 464 });
    expect(at(20)).toBeNull();
  });

  it("keeps an employment I-485's people: one time for every field office says nothing against one quick office", () => {
    const reports = peers("i485-gc", { "": 359, "office:SFV": 150 });
    const posted = figures({ i485Posted: { "131A": months(11, 47.5), "131A|FOD": months(11, 11) } });
    expect(compareStep("adjustment", "now", { i485FilingDate: "2026-06-01", i485FieldOffice: "SFV" }, reports, posted, TODAY)).toMatchObject({ p90: 150 });
    expect(compareStep("adjustment", "now", { i485FilingDate: "2026-06-01" }, reports, posted, TODAY)).toMatchObject({ p90: 359 });
  });

  it("never compares a work permit or travel document with reports far under the posted time", () => {
    const steps = { ...peers("i485-ead", { "": 292 }).steps, ...peers("i485-ap", { "": 348 }).steps };
    const posted = figures({ steps: { ...FIGURES.steps, ead: { official: months(16, 16), community: null }, ap: { official: months(16, 16), community: null } } });
    const c = { i485FilingDate: "2026-02-01", eadApprovalDate: "2026-06-01", apApprovalDate: "2026-07-01" };
    for (const step of ["ead", "ap"] as const) expect(compareStep(step, "done", c, { ...PEERS, steps }, posted, TODAY)).toBeNull();
  });
});

it("calls a long wait shared, never slow, while most who filed the same month still wait", () => {
  const now = go("adjustment", "now", { i485FilingDate: "2025-12-01" })!;
  const month = (share: number) => ({ who: "I-485s with IOE numbers filed in December 2025", share, approved: share, counted: 900, whole: false });
  expect(now.you?.pace).toBe("slow");
  expect(paceWords(now, month(0.3))).toBe("Most are still waiting, like you");
  expect(paceWords(now, month(0.6))).toBe("Longer than most so far");
});
