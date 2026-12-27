import { afterEach, describe, expect, it, vi } from "vitest";

import { caseRoadView, nowStepLabel, PROOFS, type RoadCase } from "../caseRoadView";
import { myCaseRoad } from "../myCase/road";
import { bulletinSentence, i485FilingSentence, visaCurrentOf, withVisaCurrent, type LineReading } from "../visaAvailability";

// A step is ticked done only with evidence: its own decision (an approval date, or an approved status read from its
// receipt), or a later recorded step that can't exist without it. Filed or received is under way; nothing is ahead.
const stateOf = (c: RoadCase) => Object.fromEntries(caseRoadView(c).map((s) => [s.id, s.state]));
const received = (receipt: string) => ({ receipt, checkedAt: 0, status: "Case Was Received and A Receipt Notice Was Sent" });
const approved = (receipt: string) => ({ receipt, checkedAt: 0, status: "Case Was Approved" });
const I130 = "IOE0000000011";

describe("a family road through the consulate", () => {
  const consular: RoadCase = { caseStatus: "i130", caseBasis: "family", familyCategory: "F2A", greenCardPath: "consular", countryOfBirth: "MX" };

  it("ticks nothing while the I-130 receipt reads Case Was Received", () => {
    // Arrange: the Dec 11 report, a stored stage ahead of the facts included
    const c = { ...consular, caseStatus: "consular" as const, i130ReceiptNumber: I130, i130FilingDate: "2026-11-20", receiptChecks: { i130ReceiptNumber: received(I130) } };
    // Act
    const s = stateOf(c);
    // Assert
    expect(s).toEqual({ i130: "now", visa: "ahead", consular: "ahead", card: "ahead" });
  });

  it("ticks the I-130 on an approved status read from its own receipt, and puts the person in line", () => {
    const s = stateOf({ ...consular, i130ReceiptNumber: I130, receiptChecks: { i130ReceiptNumber: approved(I130) } });
    expect(s).toMatchObject({ i130: "done", visa: "now", consular: "ahead" });
  });

  it("never reads an approval checked for a receipt the case no longer holds", () => {
    const s = stateOf({ ...consular, i130ReceiptNumber: "IOE0000000012", receiptChecks: { i130ReceiptNumber: approved(I130) } });
    expect(s.i130).toBe("now");
  });

  it("ticks the visa step only once the priority date is current on this month's chart", () => {
    const at = { ...consular, i130FilingDate: "2021-01-05", i130ApprovalDate: "2023-02-01" };
    expect(stateOf(at).visa).toBe("now");
    expect(stateOf({ ...at, visaCurrent: false }).visa).toBe("now");
    expect(stateOf({ ...at, visaCurrent: true })).toMatchObject({ visa: "done", consular: "now" });
  });

  it("reads NVC's case as the petition's approval, and a consulate's interview as a visa that's available", () => {
    expect(stateOf({ ...consular, i130FilingDate: "2021-01-05", nvcReceivedDate: "2024-03-01" })).toMatchObject({ i130: "done", visa: "now", consular: "now" });
    expect(stateOf({ ...consular, i130FilingDate: "2021-01-05", consularInterviewDate: "2026-02-10" })).toMatchObject({ i130: "done", visa: "done", consular: "now" });
  });
});

describe("filings that run at the same time never prove each other's decision", () => {
  it("keeps a family I-130 filed with the I-485 under way beside it", () => {
    const c: RoadCase = { caseStatus: "i485", caseBasis: "family", familyCategory: "F2A", countryOfBirth: "MX", greenCardPath: "adjustment", i130FilingDate: "2026-01-05", i485FilingDate: "2026-01-05" };
    expect(stateOf(c)).toEqual({ i130: "now", visa: "now", i485: "now", card: "ahead" });
    expect(nowStepLabel(c)).toBe("Now: I-130, visa availability and I-485");
  });

  it("ticks an immediate relative's visa step, whose visa is always available, and nothing else it can't prove", () => {
    const c: RoadCase = { caseStatus: "i485", caseBasis: "family", familyCategory: "IR", greenCardPath: "adjustment", i130FilingDate: "2026-01-05", i485FilingDate: "2026-01-05" };
    expect(stateOf(c)).toEqual({ i130: "now", visa: "done", i485: "now", card: "ahead" });
  });

  it("keeps an I-140 filed with the I-485 under way, and the PERM it rests on ticked", () => {
    const c: RoadCase = { caseStatus: "i485", ebCategory: "EB-2", countryOfBirth: "IN", greenCardPath: "adjustment", i140FilingDate: "2026-04-01", i485FilingDate: "2026-04-01" };
    expect(stateOf(c)).toMatchObject({ pwd: "done", recruitment: "done", perm: "done", i140: "now", visa: "now", i485: "now" });
  });
});

describe("a later recorded step proves what came before it", () => {
  it("keeps an I-485-only PERM case's PERM and I-140 ticked, with no date made up for them", () => {
    const steps = caseRoadView({ caseStatus: "i485", ebCategory: "EB-3-professional", greenCardPath: "adjustment", i485FilingDate: "2026-05-12" });
    expect(Object.fromEntries(steps.map((s) => [s.id, s.state]))).toMatchObject({ pwd: "done", recruitment: "done", perm: "done", i140: "done", visa: "now", i485: "now" });
    expect(steps.find((s) => s.id === "i140")).toMatchObject({ events: [], started: null, ended: null });
  });

  it("reads an I-485's approval as the petition's and the visa's", () => {
    const s = stateOf({ caseStatus: "i485", ebCategory: "EB-2", greenCardPath: "adjustment", i140FilingDate: "2025-01-02", i485FilingDate: "2025-01-02", i485ApprovalDate: "2026-03-01" });
    expect(s).toMatchObject({ i140: "done", visa: "done", i485: "done", card: "now" });
  });

  it("holds every proof in one table, each with its reason", () => {
    expect(PROOFS.length).toBeGreaterThan(0);
    for (const p of PROOFS) expect(p.why.length).toBeGreaterThan(10);
  });
});

describe("recruitment, whose stage moves once every day is in", () => {
  afterEach(() => vi.useRealTimers());

  it("stays under way until its last day is over, then hands on to the PERM", () => {
    const c: RoadCase = { caseStatus: "recruitment", progressStatus: "waiting_period", caseBasis: "employment", ebCategory: "EB-2", pwdDeterminationDate: "2026-07-14", pwdExpirationDate: "2027-06-30", sundayAdFirstDate: "2026-12-06", sundayAdSecondDate: "2026-12-13", noticeOfFilingStartDate: "2026-12-01", noticeOfFilingEndDate: "2026-12-15", jobOrderStartDate: "2026-12-01", jobOrderEndDate: "2026-12-31" };
    for (const [today, recruitment, perm] of [["2026-12-27", "now", "ahead"], ["2027-01-01", "done", "now"]] as const) {
      vi.useFakeTimers({ now: new Date(`${today}T17:00:00Z`) });
      expect(stateOf(c)).toMatchObject({ pwd: "done", recruitment, perm });
    }
  });
});

describe("the visa step with nothing to read it by", () => {
  it("isn't ticked and says what to add", () => {
    const step = caseRoadView({ caseStatus: "i140", caseBasis: "employment", i140ApprovalDate: "2026-02-01" }).find((s) => s.id === "visa")!;
    expect(step.state).toBe("now");
    expect(step.note).toBe("Add your preference category, your country of birth and your priority date (the day your PERM was filed), and we'll check this step against the visa bulletin.");
    const family = caseRoadView({ caseStatus: "i130", caseBasis: "family", i130ApprovalDate: "2026-02-01", countryOfBirth: "MX", i130FilingDate: "2021-01-05" }).find((s) => s.id === "visa")!;
    expect(family.note).toBe("Add your family category, and we'll check this step against the visa bulletin.");
  });

  it("says nothing once it's done", () => {
    const step = caseRoadView({ caseStatus: "i140", caseBasis: "employment", i140ApprovalDate: "2026-02-01", visaCurrent: true }).find((s) => s.id === "visa")!;
    expect(step.state).toBe("done");
    expect(step.note).toBeUndefined();
  });
});

describe("the person's own case page reads the same rule", () => {
  it("leaves the I-130 under way and the line unticked on the Dec 11 consular road", () => {
    const r = myCaseRoad({ caseBasis: "family", familyCategory: "F2A", greenCardPath: "consular", i130ReceiptNumber: I130, i130FilingDate: "2026-11-20", receiptChecks: { i130ReceiptNumber: received(I130) } });
    expect(r.steps.map((s) => [s.key, s.state])).toEqual([
      ["petition", "now"],
      ["line", "ahead"],
      ["consulate", "ahead"],
      ["card", "ahead"],
    ]);
  });

  it("ticks the line on the bulletin's reading, as the home does", () => {
    const base = { caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", greenCardPath: "adjustment", i140ApprovalDate: "2026-06-01" };
    expect(myCaseRoad(base).steps.find((s) => s.key === "line")?.state).toBe("now");
    expect(myCaseRoad({ ...base, visaCurrent: true }).steps.find((s) => s.key === "line")?.state).toBe("done");
  });
});

describe("which chart decides the visa step", () => {
  const line = (finalAction: string, datesForFiling: string): LineReading["line"] => ({
    set: "employment",
    category: "EB2",
    country: "india",
    months: [{ month: "2026-12", finalAction, datesForFiling }],
  }) as never;
  const c = { caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", eta9089FilingDate: "2014-06-01" };

  it("reads an adjustment by the Final Action chart, even in a month USCIS takes I-485s by Dates for Filing", () => {
    // Filing under Dates for Filing isn't a visa number: an EB-2 India filer can wait years after it for Final Action.
    const reading = { line: line("01JAN13", "01JAN15"), uscisChart: { month: "2026-12", chart: "Dates for Filing" as const } };
    expect(visaCurrentOf({ ...c, greenCardPath: "adjustment" }, reading)).toBe(false);
    expect(visaCurrentOf({ ...c, greenCardPath: "adjustment", eta9089FilingDate: "2012-06-01" }, reading)).toBe(true);
  });

  it("reads a consular case by the Final Action chart, the one State issues visas by", () => {
    const reading = { line: line("01JAN13", "01JAN15"), uscisChart: { month: "2026-12", chart: "Dates for Filing" as const } };
    expect(visaCurrentOf({ ...c, greenCardPath: "consular" }, reading)).toBe(false);
    expect(visaCurrentOf({ ...c, greenCardPath: "consular", eta9089FilingDate: "2012-06-01" }, reading)).toBe(true);
  });

  it("says the day an I-485 can go in by the chart USCIS named, apart from whether a visa number is there", () => {
    const months = [{ month: "2027-01", finalAction: "01JAN13", datesForFiling: "01JAN15" }, { month: "2026-12", finalAction: "01JAN13", datesForFiling: "01JAN14" }];
    const at = (uscisCharts: LineReading["uscisCharts"], pd = c.eta9089FilingDate) =>
      withVisaCurrent({ ...c, eta9089FilingDate: pd }, { line: { ...line("C", "C"), months } as never, uscisChart: null, uscisCharts }, "2026-12-25") as { visaCurrent?: boolean; i485OpensOn?: string | null };
    const filing = "Dates for Filing" as const;
    const final = "Final Action Dates" as const;
    // January's bulletin, printed in December, opens filing on January 1, never today.
    expect(at([{ month: "2027-01", chart: filing }, { month: "2026-12", chart: filing }])).toMatchObject({ visaCurrent: false, i485OpensOn: "2027-01-01" });
    expect(at([{ month: "2027-01", chart: filing }, { month: "2026-12", chart: filing }], "2013-06-01").i485OpensOn).toBe("2026-12-25");
    expect(at([{ month: "2027-01", chart: final }, { month: "2026-12", chart: final }]).i485OpensOn).toBeNull();
    // A month USCIS hasn't named its chart for opens nothing.
    expect(at([{ month: "2026-12", chart: filing }]).i485OpensOn).toBeNull();
    expect(at(null, "2012-06-01")).toMatchObject({ visaCurrent: true, i485OpensOn: null });
  });

  it("marks a case the bulletin couldn't be read for as unread, and leaves one with no place in it alone", () => {
    const empty = { line: null, uscisChart: null } as unknown as LineReading;
    for (const reading of [null, empty]) {
      expect(withVisaCurrent(c, reading, "2026-12-25")).toEqual({ ...c, visaUnread: true });
      for (const other of [{ ...c, countryOfBirth: undefined }, { ...c, eta9089FilingDate: undefined }]) expect(withVisaCurrent(other, reading, "2026-12-25")).toEqual(other);
    }
  });

  it("can't read a case with no priority date or no line", () => {
    const reading = { line: line("C", "C"), uscisChart: null };
    expect(visaCurrentOf({ caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN" }, reading)).toBeNull();
    expect(visaCurrentOf({ ...c, countryOfBirth: undefined }, reading)).toBeNull();
  });
});

describe("what the month's bulletin means for the case", () => {
  const month = "December 2026";
  const both = { finalAction: true, datesForFiling: true };
  const filing = { finalAction: false, datesForFiling: true };
  const neither = { finalAction: false, datesForFiling: false };

  it("reads a consular case in State's frame, and never as an I-485, whatever chart USCIS names", () => {
    const at = (current: typeof both) => bulletinSentence({ path: "consular", i485Filed: false, month, current })!;
    expect(at(both)).toMatch(/^For December 2026, your priority date is current on the Final Action chart\. A visa is ready for issuance, subject to your assigned post's scheduling times and your eligibility\.$/);
    expect(at(filing)).toMatch(/current on the Dates for Filing chart, so your case is ready for the National Visa Center \(NVC\): NVC issues its welcome letter and begins accepting your visa application\. A visa can be issued once your priority date is current on the Final Action chart too\.$/);
    expect(at(neither)).toMatch(/isn't current on either chart yet/);
    for (const c of [both, filing, neither]) expect(at(c)).not.toMatch(/I-485/);
  });

  it("tells a filed I-485 whether it can be approved, and leaves an unfiled one to the filing sentence", () => {
    expect(bulletinSentence({ path: "adjustment", i485Filed: true, month, current: filing })).toMatch(/^Your I-485 is filed\. .*isn't current on the Final Action chart/);
    expect(bulletinSentence({ path: "adjustment", i485Filed: false, month, current: both })).toBeNull();
  });
});

describe("a PERM case kept only as a stage, with no dates", () => {
  // 4 of 315 sampled waiting-side cases on Dec 14 2026: stored at the I-140, nothing else typed.
  it("keeps the PERM steps a stage at the I-140 proves, and puts the case at its I-140", () => {
    const s = stateOf({ caseStatus: "i140", progressStatus: "working" } as RoadCase);
    expect(s).toMatchObject({ pwd: "done", recruitment: "done", perm: "done", i140: "now" });
  });

  it("keeps the PERM steps at the I-485 stage, and counts the I-140 as passed when nothing of it is kept", () => {
    const s = stateOf({ caseStatus: "i485", progressStatus: "filed" } as RoadCase);
    expect(s).toMatchObject({ pwd: "done", recruitment: "done", perm: "done", i140: "done" });
  });
});

describe("a closed PERM case whose recruitment ran", () => {
  // 6 of 315 sampled cases on Dec 14 2026: closed after recruitment, its days kept.
  it("ticks the recruitment it recorded the last day of", () => {
    const s = stateOf({ caseStatus: "closed", pwdDeterminationDate: "2025-06-02", recruitmentStartDate: "2025-07-01", jobOrderStartDate: "2025-07-01", recruitmentEndDate: "2025-08-15" } as RoadCase);
    expect(s).toMatchObject({ pwd: "done", recruitment: "done" });
  });

  it("leaves an open case's recruitment to what follows it, since its last day can still be ahead", () => {
    const s = stateOf({ caseStatus: "recruitment", pwdDeterminationDate: "2025-06-02", jobOrderStartDate: "2025-07-01", recruitmentEndDate: "2099-08-15" } as RoadCase);
    expect(s.recruitment).not.toBe("done");
  });
});


describe("a PERM case certified on DOL's live record", () => {
  // DOL's live service gives no decision day for a case its published files don't hold yet (Dec 20 2026: a certified
  // case read "You're at PERM" with a decision estimate and a queue position).
  const perm: RoadCase = { caseStatus: "eta9089", progressStatus: "filed", caseNumber: "G-200-26148-958224", eta9089FilingDate: "2026-05-28" };

  it("ticks PERM and moves the road on to the I-140 when the live status reads CERTIFIED", () => {
    const s = stateOf({ ...perm, liveStatus: "CERTIFIED" });
    expect(s).toMatchObject({ perm: "done", i140: "now" });
  });

  it("keeps PERM under way while DOL's live status is still a review", () => {
    const s = stateOf({ ...perm, liveStatus: "ANALYST REVIEW" });
    expect(s).toMatchObject({ perm: "now", i140: "ahead" });
  });

  it("never reads a wage request's live status as the PERM's", () => {
    const s = stateOf({ ...perm, caseNumber: "P-100-26148-958224", liveStatus: "CERTIFIED" });
    expect(s.perm).not.toBe("done");
  });
});

describe("a spouse or child on the main applicant's petition (a derivative)", () => {
  // Dec 19 2026 review: a derivative has no wage request, PERM or I-140 of its own; its road starts at the line.
  const derivative: RoadCase = { caseStatus: "i485", caseBasis: "employment", ebCategory: "EB-3-skilled", derivative: true, householdOf: "main1", householdRole: "spouse" };

  it("draws the line, the green card step and the card, never the main case's steps", () => {
    expect(Object.keys(stateOf(derivative))).toEqual(["visa", "i485", "card"]);
  });

  it("keeps every step for a spouse with a case of their own", () => {
    expect(Object.keys(stateOf({ ...derivative, derivative: undefined }))).toContain("i140");
  });
});

describe("whether an unfiled I-485 can be filed, once State has printed next month's bulletin", () => {
  // December's Dates for Filing cutoff is before this priority date; January's is past it.
  const cell = (iso: string) => ({ EB2: { india: iso } });
  const bulletins = [
    { bulletinMonth: "2026-12", finalAction: cell("01JAN14"), datesForFiling: cell("01JAN15") },
    { bulletinMonth: "2027-01", finalAction: cell("01MAY14"), datesForFiling: cell("01JUN15") },
  ] as never;
  const ask = (charts: { month: string; chart: "Dates for Filing" | "Final Action Dates" | null }[] | null, today: string, priorityDate = "2015-03-01") =>
    i485FilingSentence({ bulletins, charts, category: "EB2", country: "india" as never, priorityDate, today });
  const DEC = { month: "2026-12", chart: "Dates for Filing" as const };
  const JAN = { month: "2027-01", chart: "Dates for Filing" as const };

  it("reads December's chart against December's cutoff, never January's", () => {
    expect(ask([DEC], "2026-12-23")).toBe(
      "Not yet for the I-485: for December 2026, USCIS accepts filings by the Dates for Filing chart, and your priority date isn't current on it. USCIS hasn't named its chart for January 2027 yet.",
    );
  });

  it("opens filing on the first of a month that hasn't begun", () => {
    expect(ask([JAN, DEC], "2026-12-30")).toMatch(/^You can file your I-485 from January 1, 2027: for January 2027, /);
    expect(ask([JAN, DEC], "2027-01-01")).toMatch(/^You can file your I-485 now: for January 2027, /);
  });

  it("says now when this month's own chart already reaches the date", () => {
    expect(ask([JAN, DEC], "2026-12-30", "2014-06-01")).toMatch(/^You can file your I-485 now: for December 2026, /);
  });

  it("says it holds inside the United States while the case hasn't said US or consulate", () => {
    expect(
      i485FilingSentence({ bulletins, charts: [JAN, DEC], category: "EB2", country: "india" as never, priorityDate: "2014-06-01", today: "2026-12-30", pathPicked: false }),
    ).toMatch(/^If you're in the United States, you can file your I-485 now: for December 2026, /);
  });

  it("claims nothing from a notice that's a month old, or one that couldn't be read", () => {
    expect(ask([DEC], "2027-01-02")).toBeNull();
    expect(ask([{ month: "2026-12", chart: null }], "2026-12-23")).toBeNull();
    expect(ask(null, "2026-12-23")).toBeNull();
  });
});
