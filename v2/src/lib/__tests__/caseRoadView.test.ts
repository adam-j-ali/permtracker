import { describe, expect, it } from "vitest";

import { caseRoadView, nowStepLabel, roadEstimateLines, roadEstimateWindow, roadStepFacts, roadStepAsks, roadStepLines, roadStepWindow, windowSourceWords, roadWindowWords } from "../caseRoadView";
import type { StepFiguresPayload } from "../caseStepEstimates";
import { ROAD } from "../road";

// The steps come from the one road (src/lib/road.ts): a PERM case's are all of them, the consulate standing in for
// the I-485 when it finishes abroad, and the card after.
const theRoad = (finish: "i485" | "consular") => [...ROAD.map((s) => s.id).filter((id) => id !== (finish === "i485" ? "consular" : "i485")), "card"];

const ids = (steps: { id: string }[]) => steps.map((s) => s.id);
const stateOf = (steps: { id: string; state: string }[], id: string) => steps.find((s) => s.id === id)?.state;

describe("caseRoadView: which steps", () => {
  it("takes a PERM case from the wage request to the card, through the I-485 when it adjusts", () => {
    const r = caseRoadView({ caseStatus: "pwd", greenCardPath: "adjustment" });
    expect(ids(r)).toEqual(theRoad("i485"));
  });

  it("goes through the consulate on a consular case", () => {
    expect(ids(caseRoadView({ caseStatus: "i140", greenCardPath: "consular" }))).toEqual(theRoad("consular"));
  });

  it("walks the consulate's steps in State's order, each the person typed", () => {
    const r = caseRoadView({
      caseStatus: "consular",
      greenCardPath: "consular",
      nvcReceivedDate: "2024-10-01",
      nvcWelcomeLetterDate: "2024-10-03",
      nvcFeesPaidDate: "2024-10-10",
      ds260SubmittedDate: "2024-11-01",
      nvcDocumentarilyCompleteDate: "2025-01-15",
      consularInterviewLetterDate: "2025-04-02",
      consularInterviewDate: "2025-05-06",
      consularAdminProcessingDate: "2025-05-06",
      visaIssuedDate: "2025-06-02",
      usEntryDate: "2025-07-01",
    });
    expect(r.find((s) => s.id === "consular")?.events.map((e) => e.label)).toEqual([
      "At the NVC",
      "Welcome letter",
      "Fees paid",
      "DS-260 sent",
      "Documentarily complete",
      "Interview letter",
      "Interview",
      "221(g) processing",
      "Visa issued",
      "Entered the US",
    ]);
  });

  it("starts a self-petition at its I-140 and a family case at its I-130", () => {
    expect(ids(caseRoadView({ caseStatus: "i140", ebCategory: "EB-2-NIW" }))[0]).toBe("i140");
    expect(ids(caseRoadView({ caseStatus: "i130", caseBasis: "family" }))[0]).toBe("i130");
  });

  it("names the last step before the card for both ways until the path is chosen", () => {
    const r = caseRoadView({ caseStatus: "i140" });
    expect(r.find((s) => s.id === "i485")?.name).toBe("I-485 or consular processing");
  });

  it("names the last step by the path its dates belong to, and starts an I-485 on its receipt day when that's all the case has", () => {
    const i485 = caseRoadView({ caseStatus: "i485", i485ReceiptDate: "2026-11-03" }).find((s) => s.id === "i485");
    expect(i485).toMatchObject({ name: "I-485", state: "now", started: "2026-11-03" });
    expect(caseRoadView({ caseStatus: "i485", i485FilingDate: "2026-10-30", i485ReceiptDate: "2026-11-03" }).find((s) => s.id === "i485")?.started).toBe("2026-10-30");
    expect(ids(caseRoadView({ caseStatus: "i140", nvcReceivedDate: "2026-08-04" }))).toContain("consular");
  });

  it("dates an asylum case's travel document on the I-589 it came before the I-485 with, and its RFE beside it", () => {
    const base = { caseBasis: "asylum", caseStatus: "i485", i589FilingDate: "2024-01-05", apFilingDate: "2025-03-03", apApprovalDate: "2025-08-04",
      rfeEntries: [{ form: "I-131", receivedDate: "2025-05-05" }] };
    for (const facts of [{}, { asylumDecisionDate: "2025-02-03", i485FilingDate: "2026-02-09" }]) {
      const steps = caseRoadView({ ...base, ...facts } as never);
      const [asylum, i485] = [steps.find((s) => s.id === "asylum")!, steps.find((s) => s.id === "i485")!].map((s) => JSON.stringify(s));
      expect(asylum).toContain("Travel document approved");
      expect(asylum).toContain("Travel document RFE received");
      expect(i485).not.toContain("Travel document");
    }
    expect(caseRoadView(base as never).find((s) => s.id === "i485")!.state).toBe("ahead");
  });

  it("never offers an asylum case the consulate: an asylee's green card is the I-485, in the US", () => {
    for (const facts of [{}, { i589FilingDate: "2026-01-05" }, { i589FilingDate: "2024-01-05", asylumDecisionDate: "2026-01-05", asylumOfficeOutcome: "granted" }]) {
      expect(caseRoadView({ caseBasis: "asylum", caseStatus: "i485", ...facts }).map((s) => s.name)).toEqual(["Asylum (I-589)", "I-485", "Green card"]);
    }
  });
});

describe("caseRoadView: where the case is", () => {
  it("marks the steps before the case's stage done and the ones after it ahead", () => {
    const r = caseRoadView({ caseStatus: "eta9089", greenCardPath: "adjustment", pwdDeterminationDate: "2025-03-01" });
    expect(stateOf(r, "pwd")).toBe("done");
    expect(stateOf(r, "recruitment")).toBe("done");
    expect(stateOf(r, "perm")).toBe("now");
    expect(stateOf(r, "i140")).toBe("ahead");
  });

  it("puts an approved I-140 waiting on its date at visa availability", () => {
    const r = caseRoadView({ caseStatus: "i140", greenCardPath: "adjustment", i140ApprovalDate: "2026-02-01" });
    expect(stateOf(r, "i140")).toBe("done");
    expect(stateOf(r, "visa")).toBe("now");
  });

  it("marks every step done once the card has come", () => {
    const r = caseRoadView({ caseStatus: "complete", greenCardPath: "adjustment", cardReceivedDate: "2027-01-10" });
    expect(r.every((s) => s.state === "done")).toBe(true);
  });

  it("stops at a denial", () => {
    const r = caseRoadView({ caseStatus: "closed", greenCardPath: "adjustment", i140ApprovalDate: "2026-01-01", i485FilingDate: "2026-02-01", i485DenialDate: "2026-09-01" });
    expect(stateOf(r, "i485")).toBe("stopped");
    expect(stateOf(r, "card")).toBe("ahead");
    // A step before the stop is done only on its evidence: the I-140's approval; the bulletin's step was never read.
    expect(stateOf(r, "visa")).toBe("ahead");
    expect(stateOf(r, "i140")).toBe("done");
  });
});

describe("caseRoadView: each step's dates", () => {
  it("lists a step's own dates, oldest first, leaving out the ones not entered", () => {
    const r = caseRoadView({
      caseStatus: "i485",
      greenCardPath: "adjustment",
      i485FilingDate: "2026-03-01",
      i485BiometricsDate: "2026-04-10",
      eadApprovalDate: "2026-07-02",
    });
    expect(r.find((s) => s.id === "i485")?.events).toEqual([
      { label: "I-485 filed", date: "2026-03-01" },
      { label: "Biometrics", date: "2026-04-10" },
      { label: "Work permit approved", date: "2026-07-02" },
    ]);
  });

  it("gives a step its first and last date", () => {
    const r = caseRoadView({ caseStatus: "eta9089", pwdFilingDate: "2025-01-02", pwdDeterminationDate: "2025-04-01" });
    expect(r.find((s) => s.id === "pwd")).toMatchObject({ started: "2025-01-02", ended: "2025-04-01" });
  });
});

describe("roadEstimateLines", () => {
  const day = (iso: string) => iso;

  it("puts the PERM's likely decision and its range under the PERM step", () => {
    const lines = roadEstimateLines(
      { step: "perm", perm: { estimate: { kind: "date", estimatedDate: "2026-05-01", earliestDate: "2026-04-01", latestDate: "2026-06-15" } } },
      day,
      "2026-03-01",
    );
    expect(lines).toEqual({ perm: "Likely decided around 2026-05-01, between 2026-04-01 and 2026-06-15." });
  });

  it("puts the wage request's likely day under its step", () => {
    expect(roadEstimateLines({ step: "pwd", pwd: { date: "2026-02-10" } }, day, "2026-02-01")).toEqual({ pwd: "Likely determined around 2026-02-10." });
  });

  it("never puts a day behind the reader ahead of them", () => {
    const perm = (today: string) =>
      roadEstimateLines({ step: "perm", perm: { estimate: { kind: "date", estimatedDate: "2026-05-01", earliestDate: "2026-04-01", latestDate: "2026-06-15" } } }, day, today).perm;
    expect(perm("2026-04-01")).toBe("Likely decided around 2026-05-01, and by 2026-06-15.");
    expect(perm("2026-05-01")).toBe("Likely decided by 2026-06-15.");
    expect(perm("2026-06-15")).toBe("Likely decided by 2026-06-15.");
    expect(perm("2026-06-16")).toBe("A decision was likely by 2026-06-15.");
    const pwd = (today: string) => roadEstimateLines({ step: "pwd", pwd: { date: "2026-02-10" } }, day, today).pwd;
    expect(pwd("2026-02-10")).toBe("Likely determined around 2026-02-10.");
    expect(pwd("2026-02-11")).toBe("A determination was likely by 2026-02-10.");
  });

  it("says nothing without a dated estimate", () => {
    expect(roadEstimateLines({ step: "perm", perm: { estimate: { kind: "no-date" } } }, day)).toEqual({});
    expect(roadEstimateLines({ step: null }, day)).toEqual({});
  });
});

describe("caseRoadView: the petition's own form", () => {
  it("names an EB-5 case's petition the I-526 and an EB-4's the I-360, its dates too", () => {
    const eb5 = caseRoadView({ caseStatus: "i140", ebCategory: "EB-5", i140FilingDate: "2026-01-05" });
    expect(eb5[0]).toMatchObject({ id: "i140", name: "I-526", events: [{ label: "I-526 filed", date: "2026-01-05" }] });
    expect(caseRoadView({ caseStatus: "i140", ebCategory: "EB-4" })[0]!.name).toBe("I-360");
    expect(caseRoadView({ caseStatus: "i140", ebCategory: "EB-2-NIW" })[0]!.name).toBe("I-140");
  });
});

describe("roadStepAsks", () => {
  it("asks for the family category while an I-130 waits without one, and nothing else", () => {
    expect(roadStepAsks({ i130FilingDate: "2026-06-01" })).toEqual({ i130: "Add your family category to the case to see USCIS's posted time for this step." });
    expect(roadStepAsks({ i130FilingDate: "2026-06-01", familyCategory: "IR" })).toEqual({});
    expect(roadStepAsks({ i130FilingDate: "2026-06-01", i130ApprovalDate: "2026-12-01" })).toEqual({});
    expect(roadStepAsks({ i485FilingDate: "2026-06-01" })).toEqual({});
  });
});

describe("roadStepLines", () => {
  const official = { min: 9.5, max: 24, postedOn: "2026-11-03", where: "field offices" };
  const figures = {
    steps: { i485: { official, measured: null, community: null }, ead: { official: null, measured: null, community: null } },
    unreadable: [],
  } as unknown as StepFiguresPayload;
  const day = (iso: string) => iso;

  it("puts USCIS's posted window under a pending I-485, counted from its filing", () => {
    expect(roadStepLines(figures, { i485FilingDate: "2026-07-15" }, day)).toEqual({
      i485: "By USCIS's posted time (as of 2026-11-03), 8 in 10 are decided by 2027-04-30 at the quickest office and by 2028-07-15 at the slowest.",
    });
  });

  it("dates no pending I-485 while its priority date isn't current, and says what it waits for", () => {
    const filed = { i485FilingDate: "2026-07-15", visaCurrent: false };
    const waits = { i485: "USCIS can't approve it until the priority date is current on the Final Action chart." };
    expect(roadStepLines(figures, filed, day)).toEqual(waits);
    expect(roadStepLines(null, filed, day)).toEqual(waits);
    expect(roadStepWindow(figures, filed, "i485")).toBeNull();
    expect(roadEstimateWindow({ step: null }, figures, filed)).toBeNull();
    // Current: dated.
    expect(roadStepWindow(figures, { ...filed, visaCurrent: true }, "i485")).not.toBeNull();
    // Asked for and not read, still out or failed: no day, since the bulletin may rule it out.
    expect(roadStepWindow(figures, { i485FilingDate: "2026-07-15", visaUnread: true }, "i485")).toBeNull();
    // Null is a page that asked and wasn't told (a shared case's): not read either, so no day and no line.
    expect(roadStepWindow(figures, { ...filed, visaCurrent: null }, "i485")).toBeNull();
    expect(roadStepLines(figures, { ...filed, visaCurrent: null }, day)).toEqual({});
    expect(roadStepWindow(figures, { ...filed, visaCurrent: null, caseBasis: "family", familyCategory: "F2A" }, "i485")).toBeNull();
    // An immediate relative takes no visa number, so no bulletin is ever read for them.
    expect(roadStepWindow(figures, { ...filed, visaCurrent: null, caseBasis: "family", familyCategory: "IR" }, "i485")).not.toBeNull();
    expect(roadStepLines(figures, { ...filed, i485ApprovalDate: "2027-01-02" }, day)).toEqual({});
  });

  it("says a posted window has passed once its last day is behind the reader, never as days to come", () => {
    const filed = { i485FilingDate: "2024-07-15" };
    expect(roadStepLines(figures, filed, day, "2026-07-15").i485).toBe("By USCIS's posted time (as of 2026-11-03), 8 in 10 are decided by 2026-07-16 at the slowest office.");
    expect(roadStepLines(figures, filed, day, "2026-07-17").i485).toBe("By USCIS's posted time (as of 2026-11-03), a decision was likely by 2026-07-16.");
  });

  it("says nothing before the figures come, before the filing, or once it's decided", () => {
    expect(roadStepLines(null, { i485FilingDate: "2026-07-15" }, day)).toEqual({});
    expect(roadStepLines(figures, {}, day)).toEqual({});
    expect(roadStepLines(figures, { i485FilingDate: "2026-07-15", i485ApprovalDate: "2027-01-02" }, day)).toEqual({});
  });
});


describe("nowStepLabel: the person's own case page header", () => {
  it("names the step the road is on, never the case manager's stored stage", () => {
    // A road started from an I-140 receipt: caseStatus still says "pwd", the road is at the I-140.
    const label = nowStepLabel({ caseStatus: "pwd", ebCategory: "EB-2-NIW", i140FilingDate: "2026-03-02" });
    expect(label).toMatch(/^Now: /);
    expect(label).not.toMatch(/PWD|wage/i);
  });

  it("says the card is received once every step is done", () => {
    const label = nowStepLabel({
      caseStatus: "closed", ebCategory: "EB-2-NIW", greenCardPath: "adjustment",
      i140FilingDate: "2024-01-02", i140ApprovalDate: "2024-05-01", i485FilingDate: "2024-06-01", i485ApprovalDate: "2025-02-01",
      cardReceivedDate: "2025-02-20",
    } as never);
    expect(label).toBe("Green card received");
  });
});

describe("a closed case's road", () => {
  it("counts the visa bulletin's wait as passed once a later step has a date", () => {
    const steps = caseRoadView({
      caseStatus: "closed", ebCategory: "EB-2-NIW", greenCardPath: "adjustment",
      i140FilingDate: "2024-01-02", i140ApprovalDate: "2024-05-01", i485FilingDate: "2024-06-01", i485ApprovalDate: "2025-02-01",
    } as never);
    expect(steps.find((s) => s.id === "visa")?.state).toBe("done");
    // A closed case that stopped early leaves what it never reached ahead.
    const early = caseRoadView({ caseStatus: "closed", ebCategory: "EB-2-NIW", i140FilingDate: "2024-01-02" } as never);
    expect(early.find((s) => s.id === "visa")?.state).toBe("ahead");
  });
});

describe("the road is never behind what the case holds", () => {
  it("puts a road started from an I-140 receipt at its I-140, whatever the stored stage says", () => {
    expect(nowStepLabel({ caseStatus: "pwd", ebCategory: "EB-2", i140ReceiptNumber: "IOE0000000004", i140FilingDate: "2026-03-02" })).toBe("Now: I-140");
    expect(nowStepLabel({ caseStatus: "pwd", ebCategory: "EB-2", i140ReceiptNumber: "IOE0000000004" })).toBe("Now: I-140");
  });

  it("moves past a step once its closing date is in, and names the I-485 the case holds", () => {
    expect(nowStepLabel({ caseStatus: "pwd", ebCategory: "EB-3", i140ApprovalDate: "2026-05-02" })).not.toMatch(/I-140|Wage/);
    // The bulletin isn't read here, so the visa step is under way beside the I-485, never ticked.
    expect(nowStepLabel({ caseStatus: "pwd", i485ReceiptNumber: "IOE0000000005", i485FilingDate: "2026-01-05" })).toBe("Now: Visa availability and I-485");
  });

  it("leaves an empty road at its first step", () => {
    expect(nowStepLabel({ caseStatus: "pwd" })).toBe("Now: Wage request");
  });
});

describe("notices from the person's own USCIS account", () => {
  const c = {
    caseStatus: "i485" as const,
    greenCardPath: "adjustment" as const,
    i140ApprovalDate: "2026-05-01",
    i485FilingDate: "2026-06-01",
    accountNotices: [
      { on: "2026-06-19", title: "Appointment Scheduled", form: "I-485" },
      { on: "2026-08-01", title: "I-765 C09 Standalone Approval", form: "I-765" },
      { on: "2026-04-02", title: "Approval Notice", form: "I-140" },
      { on: "2026-09-09", title: "Something Else", form: null },
    ],
  };

  it("sit on the step their form is, in date order beside the step's own dates, labelled as from the account", () => {
    const steps = caseRoadView(c);
    expect(steps.find((s) => s.id === "i485")?.events.map((e) => e.label)).toEqual([
      "I-485 filed",
      "Appointment Scheduled (from your USCIS account)",
      "I-765 C09 Standalone Approval (from your USCIS account)",
    ]);
    expect(steps.find((s) => s.id === "i140")?.events.map((e) => e.label)).toContain("Approval Notice (from your USCIS account)");
    expect(steps.flatMap((s) => s.events).some((e) => e.label.startsWith("Something Else"))).toBe(false);
  });

  it("never move where the case stands or when a step began and ended", () => {
    const without = caseRoadView({ ...c, accountNotices: undefined });
    const withThem = caseRoadView(c);
    expect(withThem.map((s) => [s.id, s.state, s.started, s.ended])).toEqual(without.map((s) => [s.id, s.state, s.started, s.ended]));
  });

  it("never show on a road without that step: an I-485's notice on a consular case", () => {
    const consular = caseRoadView({ ...c, greenCardPath: "consular" as const, caseStatus: "consular" as const });
    expect(consular.flatMap((s) => s.events).some((e) => e.label.startsWith("Appointment Scheduled"))).toBe(false);
  });
});

describe("roadEstimateWindow: the road's estimate as days a timeline can draw", () => {
  const official = { min: 9.5, max: 24, postedOn: "2026-11-03", where: "field offices" };
  const figures = {
    steps: { i485: { official, measured: null, community: null }, ead: { official: null, measured: null, community: null } },
    unreadable: [],
  } as unknown as StepFiguresPayload;

  it("reads the PERM's range, or its one likely day when there's no range", () => {
    expect(
      roadEstimateWindow(
        { step: "perm", perm: { estimate: { kind: "date", estimatedDate: "2026-05-01", earliestDate: "2026-04-01", latestDate: "2026-06-15" } } },
        null,
        {},
      ),
    ).toEqual({ step: "perm", from: "2026-04-01", to: "2026-06-15", source: "estimate", basis: "line", likely: "2026-05-01" });
    expect(roadEstimateWindow({ step: "perm", perm: { estimate: { kind: "date", estimatedDate: "2026-05-01" } } }, null, {})).toEqual({
      step: "perm",
      from: "2026-05-01",
      to: "2026-05-01",
      source: "estimate",
      basis: "line",
      likely: "2026-05-01",
    });
  });

  it("reads the wage request's day, and USCIS's posted window for a pending I-485 on the same days as its line", () => {
    // One DOL's line has passed has no day to name.
    expect(roadEstimateWindow({ step: "pwd", pwd: { date: "2026-02-10", passed: true } }, null, {})).toBeNull();
    expect(roadEstimateWindow({ step: "pwd", pwd: { date: "2026-02-10" } }, null, {})).toEqual({
      step: "pwd",
      from: "2026-02-10",
      to: "2026-02-10",
      source: "estimate",
      basis: "line",
      likely: "2026-02-10",
    });
    expect(roadEstimateWindow({ step: null }, figures, { i485FilingDate: "2026-07-15" })).toEqual({
      step: "i485",
      from: "2027-04-30",
      to: "2028-07-15",
      source: "posted",
      basis: "posted",
      postedOn: "2026-11-03",
    });
  });

  it("names a posted window with its posting day, and a premium one as premium's own clock", () => {
    const w = { step: "i485", from: "2027-04-30", to: "2028-07-15", source: "posted" } as const;
    expect(windowSourceWords({ ...w, basis: "posted", postedOn: "2026-11-03" }, (d) => d)).toBe("USCIS's posted time (as of 2026-11-03)");
    expect(windowSourceWords({ ...w, basis: "premium" }, (d) => d)).toBe("Premium processing's clock");
    expect(windowSourceWords({ ...w, source: "reported", basis: "reported" }, (d) => d)).toBeNull();
  });

  it("says whose decision its day is on a step it doesn't end, and nothing on the decision's own step", () => {
    const time = { min: 12, max: 14, postedOn: "2026-11-03", where: "Atlanta" };
    const at = (step: string, c: object) => roadEstimateWindow({ step: null }, { ...figures, i751: time, o1: time } as never, c, { [step]: "now" });
    expect(at("i751Interview", { caseBasis: "i751", i751FilingDate: "2026-07-15" })).toMatchObject({ step: "i751Interview", dates: "I-751 decision" });
    expect(at("o1Decision", { caseBasis: "o1", o1FilingDate: "2026-07-15" })).not.toHaveProperty("dates");
  });

  it("has no window without a dated estimate or the figures", () => {
    expect(roadEstimateWindow({ step: "perm", perm: { estimate: { kind: "no-date" } } }, null, {})).toBeNull();
    expect(roadEstimateWindow({ step: null }, null, { i485FilingDate: "2026-07-15" })).toBeNull();
  });
});

describe("roadStepFacts: USCIS's quarterly counts beside a road's pending step", () => {
  const base = { steps: {}, unreadable: [] } as unknown as StepFiguresPayload;
  const quarter = (pending: number | null, denied: number | null = 258) => ({ fy: 2026, quarter: 3, received: 3710, approved: 1059, denied, pending });
  const n400 = (now: ReturnType<typeof quarter>, before: ReturnType<typeof quarter> | null = quarter(14776)) =>
    ({ ...base, n400Quarter: { office: "ATL", name: "Atlanta", now, before: before && { ...before, quarter: 2 } } }) as StepFiguresPayload;
  // At the interview: filed, biometrics done, not decided.
  const atInterview = { caseBasis: "n400", n400FilingDate: "2026-05-01", n400BiometricsDate: "2026-06-01", n400InterviewDate: "2026-11-02", i485FieldOffice: "ATL" };

  it("puts the case's field office's N-400 quarter under the naturalization step the person is at", () => {
    expect(roadStepFacts(n400(quarter(17300)), atInterview)).toEqual({
      n400Interview:
        "USCIS's count of N-400s at the Atlanta field office in Apr to Jun 2026: 3,710 received, 1,059 approved, 258 denied. At the quarter's end 17,300 were waiting, up from 14,776 the quarter before.",
    });
  });

  it("leaves a withheld cell out, and says nothing for another office's counts or a decided N-400", () => {
    expect(roadStepFacts(n400(quarter(null, null), null), atInterview).n400Interview).toBe(
      "USCIS's count of N-400s at the Atlanta field office in Apr to Jun 2026: 3,710 received, 1,059 approved.",
    );
    expect(roadStepFacts(n400(quarter(17300)), { ...atInterview, i485FieldOffice: "CHI" })).toEqual({});
    expect(roadStepFacts(n400(quarter(17300)), { ...atInterview, n400ApprovalDate: "2026-12-01" })).toEqual({});
  });

  it("gives a DACA renewal waiting on its decision the I-821D's quarterly median, and a first request none", () => {
    const figures = { ...base, dacaQuarter: { fy: 2026, quarter: 3, medianMonths: 4.1 } } as StepFiguresPayload;
    const renewal = { caseBasis: "daca", dacaRequestType: "renewal", i821dFilingDate: "2026-09-01", i821dBiometricsDate: "2026-10-01" };
    expect(roadStepFacts(figures, renewal)).toEqual({
      dacaDecision: "USCIS's typical time for the DACA requests (I-821D) it completed in Apr to Jun 2026 was 4.1 months, first requests and renewals together.",
    });
    expect(roadStepFacts(figures, { ...renewal, dacaRequestType: "initial" })).toEqual({});
    expect(roadStepFacts(null, renewal)).toEqual({});
  });

  it("gives a waiting I-130 the median USCIS printed for its own kind of relative, and none without the category", () => {
    const figures = { ...base, i130Quarter: { fy: 2026, quarter: 4, immediate: 9, other: 28.5 } } as StepFiguresPayload;
    const waiting = { caseBasis: "family", familyCategory: "IR", i130FilingDate: "2026-06-01" };
    expect(roadStepFacts(figures, waiting)).toEqual({
      i130: "Half of the I-130s it decided in Jul to Sep 2026 for a citizen's spouse, parent or child under 21 had taken 9 months or less.",
    });
    expect(roadStepFacts(figures, { ...waiting, familyCategory: "F2A" }).i130).toBe(
      "Half of the I-130s it decided in Jul to Sep 2026 for every other relative had taken 28.5 months or less.",
    );
    expect(roadStepFacts(figures, { ...waiting, familyCategory: null })).toEqual({});
    expect(roadStepFacts(figures, { ...waiting, i130ApprovalDate: "2026-12-01" })).toEqual({});
  });
});

describe("requests for evidence on the road, each on the step its form belongs to", () => {
  const events = (c: Record<string, unknown>, id: string) => caseRoadView(c as never).find((s) => s.id === id)!.events.map((e) => `${e.label} ${e.date}`);
  const entry = (form: string, receivedDate: string, responseSubmittedDate?: string) => ({
    id: `${form}-${receivedDate}`,
    form,
    receivedDate,
    responseDueDate: "2026-12-01",
    ...(responseSubmittedDate ? { responseSubmittedDate } : {}),
    createdAt: 1,
  });

  it("puts the work permit's and the travel document's beside the I-485, named, and never on the petition", () => {
    const c = {
      ebCategory: "EB-1A",
      greenCardPath: "adjustment",
      i140FilingDate: "2026-01-05",
      i485FilingDate: "2026-01-05",
      eadFilingDate: "2026-01-05",
      eadBiometricsDate: "2026-02-10",
      eadReceivedDate: "2026-07-01",
      rfeEntries: [entry("I-765", "2026-03-01", "2026-03-20"), entry("I-131", "2026-04-01"), entry("I-140", "2026-01-20")],
    };
    const i485 = events(c, "i485").join("\n");
    expect(i485).toMatch(/Work permit RFE[^\n]* 2026-03-01/);
    expect(i485).toMatch(/Work permit RFE[^\n]* 2026-03-20/);
    expect(i485).toMatch(/Travel document RFE[^\n]* 2026-04-01/);
    expect(i485).toContain("Work permit biometrics 2026-02-10");
    expect(i485).toContain("Work permit card received 2026-07-01");
    const petition = events(c, "i140").join("\n");
    expect(petition).toContain("2026-01-20");
    expect(petition).not.toMatch(/2026-03-01|2026-04-01/);
  });

  it("puts it on the work permit's own step on a TPS road, and beside the decision on an OPT road, moving neither", () => {
    const rfeEntries = [entry("I-765", "2026-03-01")];
    const tps = { caseBasis: "tps", i821FilingDate: "2026-01-05", eadFilingDate: "2026-01-05" };
    expect(events({ ...tps, rfeEntries }, "tpsWorkPermit").join()).toMatch(/RFE[^,]* 2026-03-01/);
    expect(caseRoadView({ ...tps, rfeEntries } as never).map((s) => s.state)).toEqual(caseRoadView(tps as never).map((s) => s.state));
    const opt = { caseBasis: "opt", optFilingDate: "2026-01-05" };
    expect(events({ ...opt, rfeEntries }, "optDecision").join()).toMatch(/RFE[^,]* 2026-03-01/);
    expect(caseRoadView({ ...opt, rfeEntries } as never).map((s) => s.state)).toEqual(caseRoadView(opt as never).map((s) => s.state));
  });
});

describe("roadWindowWords", () => {
  const w = { step: "i485", from: "2026-12-11", to: "2027-04-12" } as unknown as Parameters<typeof roadWindowWords>[0];
  const words = (today: string) => roadWindowWords(w, (d) => d, today);
  it("gives both ends before the range opens, and only its end once it has", () => {
    expect(words("2026-12-10")).toBe("2026-12-11 to 2027-04-12");
    expect(words("2026-12-11")).toBe("Likely by 2027-04-12");
    expect(words("2027-04-12")).toBe("Likely by 2027-04-12");
    expect(words("2027-04-13")).toBe("Was likely by 2027-04-12");
  });
});
