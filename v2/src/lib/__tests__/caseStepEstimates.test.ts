import { describe, expect, it } from "vitest";

import { ownH1bPace, KIND_LABELS, bestWindow, officialWindow, stepDayRows, stepEstimates, type EstimateCaseDates, type ReportedStep, type StepFiguresPayload } from "../caseStepEstimates";

/**
 * The green card tab's per-step estimates, worked out in the browser from the case's own dates and the three kinds of
 * figure (/api/step-estimates): the agency's posted time, our count of the receipts we check, and people's reports.
 * Each figure says which kind it is, in the words the site's sources switch uses.
 */

const FIGURES: StepFiguresPayload = {
  steps: {
    i485: {
      official: { min: 9.5, max: 24, postedOn: "2026-11-03", where: "field offices" },
      measured: {
        asOf: "2026-11-24",
        months: [
          { month: "2026-08", counted: 120, share: 0.31, low: 0.26, high: 0.36 },
          { month: "2026-07", counted: 110, share: 0.4, low: 0.35, high: 0.45 },
        ],
      },
      community: { median: 410, p25: 360, p75: 470, n: 37, windowDays: 365 },
    },
    ead: {
      official: { min: 12, max: 12, postedOn: "2026-11-03", where: "National Benefits Center" },
      measured: { asOf: "2026-11-24", months: [{ month: "2026-08", counted: 300, share: 0.6, low: 0.55, high: 0.65 }] },
      community: { median: null, p25: null, p75: null, n: 3, windowDays: null },
    },
  },
  unreadable: [],
};

describe("stepEstimates", () => {
  it("labels the three kinds the way the sources switch does", () => {
    expect(KIND_LABELS).toEqual({ official: "The agency", measured: "Our count", community: "People's reports" });
    const i485 = stepEstimates("i485", FIGURES, {});
    expect(i485.map((f) => [f.kind, f.label])).toEqual([
      ["official", "The agency"],
      ["measured", "Our count"],
      ["community", "People's reports"],
    ]);
  });

  it("reads each figure for a pending I-485 against its own filing date", () => {
    const [official, measured, community] = stepEstimates("i485", FIGURES, { i485FilingDate: "2026-07-15" });
    expect(official!.value).toBe("9.5 to 24 months");
    expect(official!.note).toMatch(/employment-based I-485s/);
    expect(official!.note).toMatch(/Posted November 3, 2026/);
    expect(official!.note).toMatch(/Counted from your filing on Jul 15, 2026/);
    // The sample's month is the one USCIS received the case: July for a July filing.
    expect(measured!.value).toBe("40%");
    expect(measured!.note).toMatch(/received in July 2026, the month yours was/);
    expect(measured!.note).toMatch(/Margin 35% to 45%, from 110 cases checked/);
    expect(community!.value).toBe("410 days");
    expect(community!.note).toMatch(/middle half 360 to 470 days\. From 37 cases finished in the last 12 months/);
    expect(community!.note).toMatch(/At the median, yours would be approved around Aug 29, 2027/);
  });

  it("uses the newest month the sample holds when the case's month isn't there, and says nothing about yours", () => {
    const [, measured] = stepEstimates("i485", FIGURES, { i485FilingDate: "2025-01-02" });
    expect(measured!.value).toBe("31%");
    expect(measured!.note).toMatch(/received in August 2026, approved so far/);
    expect(measured!.note).not.toMatch(/yours/);
  });

  it("drops the case's own dates once the step is decided", () => {
    const figures = stepEstimates("i485", FIGURES, { i485FilingDate: "2026-07-15", i485DenialDate: "2026-10-01" });
    for (const f of figures) expect(f.note).not.toMatch(/your filing|yours would/);
  });

  it("says when a kind has too few cases, never a figure from them", () => {
    const [, , community] = stepEstimates("ead", FIGURES, { i485FilingDate: "2026-07-15", eadFilingDate: "2026-07-15" });
    expect(community!.value).toBe("Too few yet");
    expect(community!.note).toMatch(/3 cases reported in the last 12 months\. A figure needs 5/);
  });

  it("says a source can't be read rather than leaving it out", () => {
    const blank: StepFiguresPayload = {
      steps: { i485: { official: null, measured: null, community: null }, ead: { official: null, measured: null, community: null } },
      unreadable: ["posted", "sample", "reported"],
    };
    const figures = stepEstimates("i485", blank, {});
    expect(figures.map((f) => f.value)).toEqual(["Not available", "Not available", "Not available"]);
  });

  it("reads the work permit from its own filing and the I-485's", () => {
    const [official, measured] = stepEstimates("ead", FIGURES, { i485FilingDate: "2026-08-03", eadFilingDate: "2026-08-03" });
    expect(official!.value).toBe("12 months");
    expect(official!.note).toMatch(/\(c\)\(9\)/);
    expect(official!.note).toMatch(/National Benefits Center/);
    expect(official!.note).toMatch(/that's Aug 3, 2027/);
    expect(measured!.note).toMatch(/I-765, every category/);
    expect(measured!.note).toMatch(/the month yours was/);
  });
});

describe("officialWindow", () => {
  it("is USCIS's posted time counted from the case's own filing, rounded to whole days", () => {
    // 9.5 and 24 months of 30.44 days: 289 and 731 days from Jul 15 2026.
    expect(officialWindow("i485", FIGURES, { i485FilingDate: "2026-07-15" })).toEqual({ from: "2027-04-30", to: "2028-07-15" });
  });

  it("is nothing before the filing, after the decision, or without a posted time", () => {
    expect(officialWindow("i485", FIGURES, {})).toBeNull();
    expect(officialWindow("i485", FIGURES, { i485FilingDate: "2026-07-15", i485ApprovalDate: "2027-01-02" })).toBeNull();
    const none = { ...FIGURES, steps: { ...FIGURES.steps, i485: { ...FIGURES.steps.i485, official: null } } } as StepFiguresPayload;
    expect(officialWindow("i485", none, { i485FilingDate: "2026-07-15" })).toBeNull();
  });
});


describe("bestWindow: the best figure with enough people dates a pending I-485", () => {
  const step = (n: number, median: number, p25: number, p75: number) => ({ median, p25, p75, n, windowDays: 365 });
  const figures = (office: Partial<{ i485: ReturnType<typeof step> | null; interview: ReturnType<typeof step> | null }> | null, communityN = 40) =>
    ({
      steps: {
        i485: { official: { min: 8, max: 12, postedOn: "2026-12-09", where: "field offices" }, measured: null, community: step(communityN, 300, 250, 400) },
        ead: { official: null, measured: null, community: null },
      },
      unreadable: [],
      ...(office ? { office: { code: "PHI", name: "Philadelphia", i485: null, interview: null, ...office } } : {}),
    }) as never;
  const pending = { i485FilingDate: "2026-06-01" };

  it("takes the office's own reports first, then everyone's, then USCIS's posted time", () => {
    expect(bestWindow("i485", figures({ i485: step(13, 113, 90, 150) }), pending)).toMatchObject({ basis: "office", from: "2026-08-30", to: "2026-10-29" });
    // Five people at the office: too few alone, so weighted with everyone's; two: everyone's alone.
    expect(bestWindow("i485", figures({ i485: step(5, 113, 90, 150) }), pending)?.note).toMatch(/weighted with everyone's/);
    expect(bestWindow("i485", figures({ i485: step(2, 113, 90, 150) }), pending)?.basis).toBe("reported");
    expect(bestWindow("i485", figures(null, 10), pending)?.basis).toBe("posted");
  });

  it("counts from the interview when the office has enough interview reports", () => {
    const w = bestWindow("i485", figures({ i485: step(13, 113, 90, 150), interview: step(9, 20, 7, 40) }), { ...pending, i485InterviewDate: "2026-12-01" });
    expect(w).toMatchObject({ basis: "office-interview", from: "2026-12-08", to: "2027-01-10" });
  });

  it("counts from the move to the field office when the office has enough reports of that move, before the filing", () => {
    const fig = figures({ i485: step(13, 113, 90, 150), transfer: step(11, 43, 30, 70) } as never);
    const moved = { ...pending, i485TransferDate: "2026-09-16" };
    expect(bestWindow("i485", fig, moved)).toMatchObject({ basis: "office-transfer", from: "2026-10-16", to: "2026-11-25" });
    expect(bestWindow("i485", fig, moved)?.note).toMatch(/counted from your move to Philadelphia/);
    // An interview, when there is one with enough reports, still comes first; too few movers fall back to the filing.
    const interviewed = bestWindow("i485", figures({ i485: step(13, 113, 90, 150), interview: step(9, 20, 7, 40), transfer: step(11, 43, 30, 70) } as never), { ...moved, i485InterviewDate: "2026-12-01" });
    expect(interviewed?.basis).toBe("office-interview");
    expect(bestWindow("i485", figures({ i485: step(13, 113, 90, 150), transfer: step(3, 43, 30, 70) } as never), moved)?.basis).toBe("office");
  });

  it("leaves an office's own reports for USCIS's figure when USCIS's own time for that office is longer than nearly all of them", () => {
    // Seattle, Dec 25 2026: nine in ten of 11 family I-485s reported by day 326, and USCIS's own time there 35.5 months.
    const at = (posted: object) => ({
      ...(figures({ i485: { ...step(11, 188, 119, 268), p90: 326 } as never }) as object),
      steps: { i485: { official: null, measured: null, community: { ...step(431, 159, 108, 274), p90: 472 } }, ead: { official: null, measured: null, community: null } },
      i485Posted: posted,
    }) as never;
    const family = { ...pending, caseBasis: "family", familyCategory: "IR", i485FieldOffice: "SEA" };
    const time = (min: number) => ({ min, max: min, postedOn: "2026-12-15", where: "Seattle" });
    expect(bestWindow("i485", at({ "131A-FAM|SEA": time(35.5) }), family, "2026-12-25")).toMatchObject({ basis: "posted", from: "2029-05-17" });
    expect(bestWindow("i485", at({ "131A-FAM|SEA": time(10) }), family, "2026-12-25")?.basis).toBe("office");
    // A time USCIS posts for every field office together says nothing against one quick office.
    expect(bestWindow("i485", at({ "131A|FOD": time(11), "131A": time(11) }), { ...pending, i485FieldOffice: "SEA" }, "2026-12-25")?.basis).toBe("office");
  });

  it("dates nothing once the I-485 is decided", () => {
    expect(bestWindow("i485", figures({ i485: step(13, 113, 90, 150) }), { ...pending, i485ApprovalDate: "2026-11-01" })).toBeNull();
  });
});

describe("bestWindow: a pending I-140", () => {
  const LANES = {
    premium: null,
    regular: { median: 200, p25: 150, p75: 260, n: 40, windowDays: 365 },
    premiumNiw: null,
    regularNiw: { median: 500, p25: 420, p75: 600, n: 12, windowDays: 365 },
  };
  const figures = { ...FIGURES, i140: LANES } as StepFiguresPayload;

  it("dates a premium petition by USCIS's own clock: 15 business days, 45 for a waiver", () => {
    const eb2 = bestWindow("i140", figures, { i140FilingDate: "2026-12-01", i140PremiumProcessing: true, i140Category: "EB-2" }, "2026-12-05");
    expect(eb2).toMatchObject({ from: "2026-12-01", basis: "premium" });
    const niw = bestWindow("i140", figures, { i140FilingDate: "2026-12-01", i140PremiumProcessing: true, i140Category: "EB-2-NIW" }, "2026-12-05");
    expect(niw!.to > eb2!.to).toBe(true);
    // USCIS's usual days are counted for the 15-day clock alone, and those are what say it's near.
    const usual = { ...figures, premiumI140: [7, 13] } as StepFiguresPayload;
    const petition = (ebCategory: string) => bestWindow("i140", usual, { caseBasis: "employment", ebCategory, i140FilingDate: "2026-12-01", i140PremiumProcessing: true }, "2026-12-05");
    expect(petition("EB-2")).toMatchObject({ opens: "2026-12-10", basis: "premium" });
    expect(petition("EB-2-NIW")?.opens).toBeUndefined();
  });

  it("never dates an EB-4's I-360 or an EB-5's I-526 by premium's clock, which 8 CFR 106.4(c) doesn't give them", () => {
    const c = { i140FilingDate: "2026-12-01", i140PremiumProcessing: true };
    for (const ebCategory of ["EB-4", "EB-5"]) expect(bestWindow("i140", figures, { ...c, ebCategory }, "2026-12-05")?.basis, ebCategory).not.toBe("premium");
  });

  it("says nothing once premium's day has passed, since an upgrade after filing restarts the clock unseen", () => {
    expect(bestWindow("i140", figures, { i140FilingDate: "2026-03-01", i140PremiumProcessing: true }, "2026-12-05")).toBeNull();
  });

  it("dates a regular petition from the people in its own lane, and only with enough of them", () => {
    expect(bestWindow("i140", figures, { i140FilingDate: "2026-06-01", i140Category: "EB-3" }, "2026-12-05")).toMatchObject({
      basis: "reported",
      from: "2026-10-29",
      to: "2027-02-16",
    });
    // The waiver's lane has 12 people: too few to date it.
    expect(bestWindow("i140", figures, { i140FilingDate: "2026-06-01", i140Category: "EB-2-NIW" }, "2026-12-05")).toBeNull();
    // EB-1 has no lane of its own.
    expect(bestWindow("i140", figures, { i140FilingDate: "2026-06-01", i140Category: "EB-1" }, "2026-12-05")).toBeNull();
  });

  it("dates nothing once the I-140 is decided", () => {
    expect(bestWindow("i140", figures, { i140FilingDate: "2026-06-01", i140ApprovalDate: "2026-11-01" }, "2026-12-05")).toBeNull();
  });

  // USCIS's December 9 2026 posting: E11 36 months, E13 29.5, the waiver 32, all at Service Center Operations.
  const posted = (months: number) => ({ min: months, max: months, postedOn: "2026-12-09", where: "Service Center Operations (SCOPS)" });
  const withPosted = { ...figures, petitions: { "I-140|136A-E11": posted(36), "I-140|136A-E13": posted(29.5), "I-140|136A-NIW": posted(32) } } as StepFiguresPayload;

  it("dates a regular EB-1 petition, which no lane holds 20 people for, by USCIS's posted time for its own kind", () => {
    // 36 months of 30.44 days is 1,096 days from Jun 1 2026; 29.5 months is 898.
    expect(bestWindow("i140", withPosted, { i140FilingDate: "2026-06-01", ebCategory: "EB-1A" }, "2026-12-05")).toMatchObject({
      basis: "posted",
      from: "2029-06-01",
      to: "2029-06-01",
    });
    expect(bestWindow("i140", withPosted, { i140FilingDate: "2026-06-01", ebCategory: "EB-1C" }, "2026-12-05")).toMatchObject({ basis: "posted", from: "2028-11-15" });
    // The older category alone can't name its row: EB-1 is three.
    expect(bestWindow("i140", withPosted, { i140FilingDate: "2026-06-01", i140Category: "EB-1" }, "2026-12-05")).toBeNull();
  });

  it("falls to the posted time when the case's own lane holds too few people, and keeps a lane that holds enough", () => {
    // The waiver's lane has 12 people.
    expect(bestWindow("i140", withPosted, { i140FilingDate: "2026-06-01", ebCategory: "EB-2-NIW" }, "2026-12-05")).toMatchObject({ basis: "posted", from: "2029-01-30" });
    expect(bestWindow("i140", withPosted, { i140FilingDate: "2026-06-01", i140Category: "EB-3" }, "2026-12-05")?.basis).toBe("reported");
  });

  it("never dates an I-360 or an I-526 from the people who reported I-140s", () => {
    expect(bestWindow("i140", withPosted, { i140FilingDate: "2026-06-01", ebCategory: "EB-4" }, "2026-12-05")).toBeNull();
    expect(bestWindow("i140", withPosted, { i140FilingDate: "2026-06-01", ebCategory: "EB-5" }, "2026-12-05")).toBeNull();
  });
});

describe("bestWindow: a family road's pending I-130", () => {
  // USCIS's December 9 2026 posting for an immediate relative: 29.5 months at field offices, 51.5 at the National Benefits Center.
  const petitions = {
    "I-130|134A-IR": { min: 29.5, max: 51.5, postedOn: "2026-12-09", where: "field offices and the National Benefits Center" },
    "I-130|134B-F41": { min: 66.5, max: 164, postedOn: "2026-12-09", where: "field offices and the National Benefits Center" },
  };
  const figures = (community: { median: number; p25: number; p75: number; p90?: number; n: number; windowDays: number } | null) =>
    ({ ...FIGURES, steps: { ...FIGURES.steps, i130: { official: null, measured: null, community } }, petitions }) as StepFiguresPayload;
  const pending = { caseBasis: "family", familyCategory: "IR", i130FilingDate: "2026-03-02" };

  it("dates it from the people who reported an I-130 once 20 or more did, counted from the filing", () => {
    const w = bestWindow("i130", figures({ median: 300, p25: 250, p75: 400, n: 24, windowDays: 365 }), pending, "2026-12-05");
    expect(w).toMatchObject({ basis: "reported", from: "2026-11-07", to: "2027-04-06" });
    expect(w?.note).toBe("24 people's reported cases");
  });

  it("else by USCIS's posted time for the case's own category, from the filing", () => {
    // 29.5 and 51.5 months of 30.44 days: 898 and 1,568 days from Mar 2 2026.
    expect(bestWindow("i130", figures({ median: 300, p25: 250, p75: 400, n: 6, windowDays: 365 }), pending, "2026-12-05")).toMatchObject({
      basis: "posted",
      from: "2028-08-16",
      to: "2030-06-17",
    });
    expect(bestWindow("i130", figures(null), { ...pending, familyCategory: "F4" }, "2026-12-05")?.to > "2035-01-01").toBe(true);
  });

  // Dec 25 2026, the live figures: three in four of 104 people had a decision by day 245, and nine in ten by day 505. In our
  // receipt sample 34% were decided at that age, and USCIS had 8 in 10 decided in 27.5 months at its quickest.
  const REPORTED = { median: 150, p25: 105, p75: 245, p90: 505, n: 104, windowDays: 183 };

  it("doesn't let quick cases' reports date one USCIS says takes longer", () => {
    expect(bestWindow("i130", figures(REPORTED), { ...pending, i130FilingDate: "2026-06-01" }, "2026-12-25")).toMatchObject({ basis: "posted", from: "2028-11-15" });
    // The same reports would date it if nine in ten of those people had waited as long as USCIS's figure.
    expect(bestWindow("i130", figures({ ...REPORTED, p90: 900 }), pending, "2026-12-25")?.basis).toBe("reported");
  });

  it("never dates one from a mix of categories when its own isn't saved", () => {
    expect(bestWindow("i130", figures({ ...REPORTED, p90: 900 }), { ...pending, familyCategory: undefined }, "2026-12-25")).toBeNull();
  });

  it("says nothing without the category, before the filing, or once decided", () => {
    expect(bestWindow("i130", figures(null), { ...pending, familyCategory: undefined }, "2026-12-05")).toBeNull();
    expect(bestWindow("i130", figures(null), { caseBasis: "family", familyCategory: "IR" }, "2026-12-05")).toBeNull();
    expect(bestWindow("i130", figures(null), { ...pending, i130ApprovalDate: "2026-11-01" }, "2026-12-05")).toBeNull();
    expect(bestWindow("i130", figures(null), { ...pending, i130DenialDate: "2026-11-01" }, "2026-12-05")).toBeNull();
  });

  it("reads the receipt date when the filing date isn't saved", () => {
    const { i130FilingDate: _f, ...rest } = pending;
    expect(bestWindow("i130", figures(null), { ...rest, i130ReceiptDate: "2026-03-02" }, "2026-12-05")).toMatchObject({ from: "2028-08-16" });
  });
});

describe("bestWindow: a request for evidence switches the step to the people whose case met one", () => {
  const figures = {
    ...FIGURES,
    rfeDecision: { median: 90, p25: 60, p75: 120, n: 25, windowDays: 365 },
    i485RfeDecision: { median: 40, p25: 20, p75: 70, n: 25, windowDays: 365 },
  } as StepFiguresPayload;
  const filed = { i485FilingDate: "2026-03-01" };

  it("dates an answered RFE from the answer", () => {
    const w = bestWindow("i485", figures, { ...filed, rfeEntries: [{ form: "I-485", receivedDate: "2026-09-01", responseSubmittedDate: "2026-10-01" }] }, "2026-12-01");
    expect(w).toMatchObject({ basis: "rfe", from: "2026-10-21", to: "2026-12-10" });
  });

  it("never dates an I-485's answer by the I-140's figure", () => {
    const answered = { ...filed, rfeEntries: [{ form: "I-485", receivedDate: "2026-09-01", responseSubmittedDate: "2026-10-01" }] };
    expect(bestWindow("i485", { ...figures, i485RfeDecision: null }, answered, "2026-12-01")).toBeNull();
    const petition = { i140FilingDate: "2026-03-01", rfeEntries: [{ receivedDate: "2026-09-01", responseSubmittedDate: "2026-10-01" }] };
    expect(bestWindow("i140", figures, petition, "2026-12-01")).toMatchObject({ basis: "rfe", from: "2026-11-30", to: "2027-01-29" });
  });

  it("dates nothing while the RFE is unanswered, even with premium's clock", () => {
    expect(bestWindow("i485", figures, { ...filed, rfeEntries: [{ form: "I-485", receivedDate: "2026-09-01" }] }, "2026-12-01")).toBeNull();
    const premium = { i140FilingDate: "2026-11-20", i140PremiumProcessing: true, rfeEntries: [{ receivedDate: "2026-11-25" }] };
    expect(bestWindow("i140", figures, premium, "2026-11-28")).toBeNull();
  });

  it("starts a premium I-140's whole period again from the answer (8 CFR 106.4(f)(3))", () => {
    // Answer sent Mon Dec 14 2026; Dec 24 (closed by Executive Order 14444), Christmas and New Year's Day skipped, day 15 is Thu Jan 7 2027, counted by hand.
    const premium = { i140FilingDate: "2026-11-20", i140PremiumProcessing: true, rfeEntries: [{ receivedDate: "2026-11-25", responseSubmittedDate: "2026-12-14" }] };
    expect(bestWindow("i140", figures, premium, "2026-12-15")).toMatchObject({ basis: "premium", from: "2026-12-14", to: "2027-01-07" });
  });

  it("holds each RFE to its own form: the I-140's (entered in its tab, naming no form) never moves the I-485", () => {
    // Filed together: the I-140's request for evidence came after the I-485 was filed, and isn't the I-485's.
    const together = { i140FilingDate: "2026-03-01", i485FilingDate: "2026-03-01", rfeEntries: [{ receivedDate: "2026-09-01", responseSubmittedDate: "2026-10-01" }] };
    expect(bestWindow("i485", figures, together, "2026-12-01")?.basis).not.toBe("rfe");
    expect(bestWindow("i140", figures, together, "2026-12-01")).toMatchObject({ basis: "rfe" });
  });

  it("dates nothing for a work permit or a travel document that met one, answered or not, and moves no other step", () => {
    const both = { ...filed, eadFilingDate: "2026-03-01", apFilingDate: "2026-03-01" };
    const plain = { ead: bestWindow("ead", figures, both, "2026-12-01"), i485: bestWindow("i485", figures, both, "2026-12-01") };
    expect(plain.ead).not.toBeNull();
    for (const answered of [undefined, "2026-10-01"]) {
      const c = { ...both, rfeEntries: [{ form: "I-765", receivedDate: "2026-09-01", ...(answered ? { responseSubmittedDate: answered } : {}) }] };
      expect(bestWindow("ead", figures, c, "2026-12-01")).toBeNull();
      expect(bestWindow("i485", figures, c, "2026-12-01")).toEqual(plain.i485);
    }
  });

  it("ignores an RFE from before the step was filed", () => {
    const w = bestWindow("i485", figures, { ...filed, rfeEntries: [{ form: "I-485", receivedDate: "2025-12-01", responseSubmittedDate: "2026-01-01" }] }, "2026-12-01");
    expect(w?.basis).not.toBe("rfe");
  });
});

describe("bestWindow: a field office with too few people to stand alone is weighted with everyone's", () => {
  const office = (n: number) => ({ code: "TAM", name: "Tampa", i485: { median: 100, p25: 80, p75: 120, n, windowDays: 365 }, interview: null });
  const c = { i485FilingDate: "2026-01-01" };

  it("moves part of the way toward the office: 4 people weigh 4 against everyone's 8", () => {
    // Everyone's: p25 360, p75 470 (FIGURES). Weight 4/12: 80*1/3 + 360*2/3 = 266.7; 120/3 + 470*2/3 = 353.3.
    const w = bestWindow("i485", { ...FIGURES, office: office(4) }, c, "2026-06-01");
    expect(w).toMatchObject({ basis: "office", from: "2026-09-25", to: "2026-12-20" });
    expect(w?.note).toMatch(/^4 people's reported cases at Tampa, weighted with everyone's/);
  });

  it("takes the office alone from 8 people, and ignores it under 3", () => {
    expect(bestWindow("i485", { ...FIGURES, office: office(8) }, c, "2026-06-01")?.note).toMatch(/^8 people's reported cases at Tampa/);
    expect(bestWindow("i485", { ...FIGURES, office: office(2) }, c, "2026-06-01")?.basis).toBe("reported");
  });
});

describe("an H-1B petition's own pace from people's reports", () => {
  const lane = (median: number, n: number) => ({ median, p25: null, p75: null, n, windowDays: null });
  const H1B = { premium: lane(17, 33), regular: lane(177, 30) };
  const waiting = { h1bFilingDate: "2026-12-01" };

  it("counts the half-way day from the case's filing, by its own premium choice", () => {
    // 17 days after Tue Dec 1 2026.
    expect(ownH1bPace({ ...waiting, premiumStartDate: "2026-12-03" }, H1B, true)).toEqual({ by: "2026-12-18", days: 17, n: 33, premium: true });
    expect(ownH1bPace(waiting, H1B, true)).toMatchObject({ days: 177, premium: false });
  });

  it("says nothing under 30 finished cases, or where the choice can't be known", () => {
    expect(ownH1bPace(waiting, { ...H1B, regular: lane(177, 29) }, true)).toBeNull();
    // The case couldn't keep an I-907's day, so an empty one says nothing.
    expect(ownH1bPace(waiting, H1B, false)).toBeNull();
    expect(ownH1bPace(waiting, null, true)).toBeNull();
  });

  it("says nothing for an upgrade, after a request for evidence, or once decided", () => {
    expect(ownH1bPace({ ...waiting, premiumStartDate: "2027-02-01" }, H1B, true)).toBeNull();
    expect(ownH1bPace({ ...waiting, rfeEntries: [{ form: "I-129" }] }, H1B, true)).toBeNull();
    expect(ownH1bPace({ ...waiting, h1bApprovalDate: "2026-12-10" }, H1B, true)).toBeNull();
    expect(ownH1bPace({ ...waiting, h1bDenialDate: "2026-12-10" }, H1B, true)).toBeNull();
  });
});

describe("the days table under a pending step", () => {
  const people = (median: number, p75: number, n = 40): ReportedStep => ({ median, p25: 10, p75, n, windowDays: 365 });
  const figures = {
    steps: {
      i485: { official: null, measured: null, community: people(200, 300) },
      ead: { official: null, measured: null, community: people(60, 90) },
      i130: { official: null, measured: null, community: people(400, 500, 5) },
    },
    unreadable: [],
  } as unknown as StepFiguresPayload;
  const rows = (c: Record<string, unknown>, steps: Parameters<typeof stepDayRows>[0] = ["i485", "ead", "ap"]) => stepDayRows(steps, figures, c as EstimateCaseDates, "2026-12-22");

  it("counts the person's days from the day the reports count from, beside the typical and the slower quarter", () => {
    expect(rows({ i485FilingDate: "2026-12-02", eadFilingDate: "2026-12-10" }).map((r) => [r.name.slice(0, 6), r.days, r.median, r.p75])).toEqual([
      ["I-485", 20, 200, 300],
      ["Work p", 20, 60, 90],
    ]);
  });

  it("leaves out a step that's decided, never filed, filed ahead of today, or reported by too few people", () => {
    expect(rows({ i485FilingDate: "2026-12-02", i485ApprovalDate: "2026-12-20" })).toEqual([]);
    expect(rows({ i485FilingDate: "2026-12-30" })).toEqual([]);
    expect(rows({ i130FilingDate: "2026-12-02" }, ["i130"])).toEqual([]);
  });

  it("reads the field office's own reports once enough people gave them", () => {
    const at = { ...figures, office: { name: "Newark", i485: people(150, 220, 9), interview: null, transfer: null } } as unknown as StepFiguresPayload;
    expect(stepDayRows(["i485"], at, { i485FilingDate: "2026-12-02" } as EstimateCaseDates, "2026-12-22")[0]).toMatchObject({ median: 150, who: "I-485s at Newark" });
  });
});
