/** The one line under a road on the home that says when: the day to act by first, else the step's own estimate. */
import { describe, expect, it } from "vitest";
import { longDate } from "@convex/lib/months";
import { k1MarryLines } from "@convex/lib/k1Road";
import { extensionFilingOpens } from "@convex/lib/perm/calculators/h1b";
import { h2bApplicationWindow } from "@convex/lib/perm/calculators/h2";
import { h1bPetitionWindow } from "@convex/lib/road/h1bPetitionWindow";
import { roadStepLines } from "@/lib/caseRoadView";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { laneWhen, type LaneFacts } from "../laneWhen";

const TODAY = "2026-12-25";
const day = (d: string) => longDate(d) ?? d;
const none: LaneFacts = { estimate: { step: null }, figures: null, courtOpen: false, premiumKept: true, household: false };
const when = (c: Record<string, unknown>, facts: Partial<LaneFacts> = {}) => laneWhen(c, { ...none, ...facts }, TODAY, day)?.text ?? null;

describe("when, on each road of the home", () => {
  it("says the K-1's day to marry by, as its case page does", () => {
    const c = { caseBasis: "k1", k1FilingDate: "2026-01-05", k1ApprovalDate: "2026-08-01", k1EntryDate: "2026-12-01" };
    expect(when(c)).toBe(k1MarryLines(c, TODAY, day)[0]);
    expect(when(c)).toContain("Marry by February 28, 2027");
  });

  it("says when an asylum case can ask for its work permit, until that's filed", () => {
    const c = { caseBasis: "asylum", i589FilingDate: "2026-11-25" };
    expect(when(c)).toBe("You can apply for your work permit from April 24, 2027, if nothing stops the clock.");
    expect(when({ ...c, i589FilingDate: "2026-06-01" })).toBe("You can apply for your work permit now, on Form I-765 under (c)(8).");
    expect(when({ ...c, eadFilingDate: "2026-12-20" })).toMatch(/^Next is the asylum interview\./);
  });

  it("says the step's own estimate once there's nothing to do but wait, in the case page's words", () => {
    const set = { office: null, sample: null, reported: null };
    const steps = Object.fromEntries(["i485", "ead", "ap", "i130", "i821", "tpsEad", "i140", "i821d", "dacaEad", "n400", "o1", "opt", "i751", "h4", "h4Stay", "k1"].map((k) => [k, set]));
    const figures = {
      steps,
      daca: { i821d: { initial: null, renewal: { min: 5.5, max: 5.5, office: null, postedOn: "2026-12-15" } }, ead: null },
      unreadable: [],
    } as unknown as StepFiguresPayload;
    const c = { caseBasis: "daca", dacaRequestType: "renewal", i821dFilingDate: "2026-11-10", i821dBiometricsDate: "2026-12-01", dacaExpirationDate: "2027-04-01" };
    // Without a posted figure there is no estimate, and the road says its step alone.
    expect(when(c)).toBeNull();
    const line = when(c, { figures });
    expect(line).toMatch(/^By USCIS's posted time .* 8 in 10 are decided by /);
    expect(Object.values(roadStepLines(figures, c as never, day, TODAY))).toContain(line);
  });

  it("never tells the reader to do what a spouse's or a child's road asks of them", () => {
    const c = { caseBasis: "k1", k1ApprovalDate: "2026-08-01", k1EntryDate: "2026-12-01" };
    expect(when(c, { household: true })).toBeNull();
  });

  it("asks for the one date that would say when, only while it's missing and still matters", () => {
    expect(when({ caseBasis: "n400" })).toBe("Add the day you became a permanent resident to see when you can file.");
    expect(when({ caseBasis: "n400", n400FilingDate: "2026-12-01" })).toMatch(/^Add your field office/);
    expect(when({ caseBasis: "n400", n400FilingDate: "2026-12-01", i485FieldOffice: "ATL" })).toBeNull();
    expect(when({ caseBasis: "i751" })).toBe("Add the day your conditional green card ends to see when you can file.");
    expect(when({ caseBasis: "i751" }, { household: true })).toBeNull();
  });

  it("asks for the wage request's number on a road with nothing on it yet, and nothing of a relative's", () => {
    expect(when({ caseBasis: "employment" })).toMatch(/^Once the employer's wage request is with DOL/);
    expect(when({ caseBasis: "employment" }, { household: true })).toBeNull();
  });
});

describe("when, on an H-1B's own road", () => {
  const h1b = (c: Record<string, unknown>, facts: Partial<LaneFacts> = {}) => when({ caseType: "h1b", ...c }, facts);
  const step = { median: 60, p25: 40, p75: 90, n: 45, bins: [] };
  const figures = { h1b: { premium: step, regular: step } } as unknown as StepFiguresPayload;

  it("puts a request for evidence first, late or not", () => {
    const rfeEntries = [{ id: "r1", form: "I-129", receivedDate: "2026-11-01", responseDueDate: "2027-01-24" }];
    expect(h1b({ h1bFilingDate: "2026-10-01", h1bEndDate: "2027-01-10", rfeEntries })).toBe("I-129 RFE response due January 24, 2027.");
    expect(h1b({ h1bFilingDate: "2026-09-01", rfeEntries: [{ ...rfeEntries[0], responseDueDate: "2026-12-20" }] })).toBe("I-129 RFE response was due December 20, 2026.");
  });

  it("says DOL's limit while the LCA waits, and nothing of it once DOL closed the LCA", () => {
    expect(h1b({ lcaFilingDate: "2026-12-22" })).toBe("DOL decides an LCA within 7 working days of receiving it.");
    expect(h1b({ lcaFilingDate: "2026-12-22", liveStatus: "WITHDRAWN" })).toBeNull();
  });

  it("says when the petition can be filed, in the case page's words", () => {
    const c = { caseType: "h1b", lcaCertificationDate: "2026-12-01", h1bStartDate: "2027-10-01" };
    expect(when(c)).toBe(h1bPetitionWindow(c, TODAY)![0]);
  });

  it("says USCIS's premium day, else how long the petition took others, counted from its own filing", () => {
    expect(h1b({ h1bFilingDate: "2026-12-18", premiumStartDate: "2026-12-18" }, { figures })).toMatch(/^USCIS acts on the premium I-129 by January \d+, 2027\.$/);
    const own = "Of 45 people who shared their H-1B dates without premium processing, half were approved within 60 days. Counted from this filing, that";
    expect(h1b({ h1bFilingDate: "2026-12-01" }, { figures })).toBe(`${own} is by January 30, 2027.`);
    expect(h1b({ h1bFilingDate: "2026-10-01" }, { figures })).toBe(`${own} was by November 30, 2026. That day has passed.`);
    // Before a case could keep its premium day, nobody can say which wait this is.
    expect(h1b({ h1bFilingDate: "2026-12-01" }, { figures, premiumKept: false })).toBeNull();
  });

  it("says the stay's end, with the extension's opening before and once it's open", () => {
    const c = { h1bFilingDate: "2024-01-05", h1bApprovalDate: "2024-02-01" };
    expect(h1b({ ...c, h1bEndDate: "2027-09-30" })).toBe(`H-1B extension filing opens ${day(extensionFilingOpens("2027-09-30"))}.`);
    expect(h1b({ ...c, h1bEndDate: "2027-02-28" })).toBe("H-1B stay ends February 28, 2027. H-1B extension filing is open now.");
    expect(h1b({ ...c, h1bEndDate: "2027-02-28", h1bExtensionFilingDate: "2026-12-01" })).toBe("H-1B stay ends February 28, 2027.");
    expect(h1b(c)).toBe("Add the day your H-1B ends to see when an extension can be filed.");
  });

  it("leaves the six-year limit to the card under the map, and a revoked petition's days unsaid", () => {
    const c = { h1bFilingDate: "2024-01-05", h1bApprovalDate: "2024-02-01", h1bEndDate: "2026-12-01", h1bFirstStatusDate: "2024-02-01" };
    expect(h1b(c)).toBeNull();
    expect(h1b({ ...c, h1bEndDate: "2027-02-28", petitionRevokedDate: "2026-11-01" })).toBeNull();
  });
});

describe("when, on an H-2A, H-2B or CW-1 road", () => {
  it("says the next filing day by its own name, and a window that's open or has closed as that", () => {
    const h2b = { caseType: "h2b", h2DateOfNeed: "2027-04-01" };
    const window = h2bApplicationWindow("2027-04-01");
    expect(when(h2b)).toBe(`Labor certification filing opens ${day(window.opens)}.`);
    // From the day it opens, the day that matters is the last one.
    expect(laneWhen(h2b, none, window.opens, day)?.text).toBe(`H-2B application window closes ${day(window.closes)}.`);
    expect(laneWhen(h2b, none, "2027-01-10", day)?.text).toBe(`H-2B application window closes ${day(window.closes)}.`);
    expect(laneWhen(h2b, none, "2027-02-10", day)?.text).toBe(`H-2B application window closed ${day(window.closes)}.`);
    expect(when({ caseType: "cw1", h2DateOfNeed: "2027-01-15" })).toBe("Labor certification filing is open now.");
  });

  it("puts an answer DOL is owed first, says the season's end once approved, and asks only for the date of need", () => {
    const filed = { caseType: "h2a", h2DateOfNeed: "2027-02-15", h2ApplicationDate: "2026-12-20" };
    expect(when({ ...filed, h2DeficiencyDate: "2026-12-23" })).toMatch(/^Answer to the notice of deficiency due (December|January) \d+, 202\d\.$/);
    // Filed and waiting on DOL, the case page states no day.
    expect(when(filed)).toBeNull();
    expect(when({ caseType: "h2b", h2PetitionFilingDate: "2026-09-01", h2PetitionApprovalDate: "2026-10-01", h2EndDate: "2027-06-30", h2FirstStatusDate: "2026-10-01" })).toBe("The season ends June 30, 2027.");
    expect(when({ caseType: "h2a" })).toBe("Add the date of need to see when each filing opens.");
    expect(when({ caseType: "h2a", h2CaseNumber: "H-300-26340-000001" })).toBeNull();
  });
});

describe("when, on a green card road at the visa bulletin, the I-485 or the consulate", () => {
  const reading = { priorityDate: "2024-03-01", latest: { kind: "date", iso: "2023-03-01" }, bulletinMonth: "2027-01", isCurrent: false, history: [] };
  const family = { caseBasis: "family", familyCategory: "F2A", chargeabilityCountry: "Mexico", i130FilingDate: "2024-03-01", i130ApprovalDate: "2026-06-01" };

  it("says where the priority date stands against the cutoff while it isn't current", () => {
    expect(when({ ...family, visaCurrent: false, visaFinalAction: reading })).toBe(
      "Your priority date, March 1, 2024, is about 12 months behind the cutoff of March 1, 2023 on the January 2027 Final Action chart.",
    );
  });

  it("says when the I-485 can be filed, never on a consular road, which says the date is current", () => {
    const current = { ...family, visaCurrent: true, visaFinalAction: { ...reading, latest: { kind: "date", iso: "2025-01-01" }, isCurrent: true }, i485OpensOn: "2027-01-01" };
    expect(when(current)).toBe("If you're in the United States, you can file your I-485 from January 1, 2027.");
    expect(when({ ...current, greenCardPath: "adjustment", i485OpensOn: TODAY })).toBe("You can file your I-485 now.");
    expect(when({ ...current, greenCardPath: "consular" })).toBe(
      "Your priority date, March 1, 2024, is before the cutoff of January 1, 2025 on the January 2027 Final Action chart, so your date is current.",
    );
    expect(when({ ...current, greenCardPath: "adjustment", i485FilingDate: "2026-12-01" })).not.toContain("can file");
  });

  it("gives an immediate relative no line to wait in, and names what's missing for anyone else", () => {
    const ir = { ...family, familyCategory: "IR" };
    expect(when(ir)).toBe("If you're in the United States, you can file your I-485 now.");
    expect(when({ ...ir, greenCardPath: "consular" })).toBe("A visa number is always available to an immediate relative, so there's no line to wait in.");
    expect(when({ ...family, chargeabilityCountry: undefined })).toBe("Add your country of birth, and we'll check this step against the visa bulletin.");
  });

  it("says nothing of the bulletin before the road is there, on an asylee's road or on a relative's", () => {
    expect(when({ ...family, i130ApprovalDate: undefined, visaCurrent: false, visaFinalAction: reading })).toBeNull();
    expect(when({ caseBasis: "asylum", i589FilingDate: "2023-01-10", asylumDecisionDate: "2025-02-01", asylumOfficeOutcome: "granted", eadApprovalDate: "2024-01-01" })).toMatch(/^The I-485 can be filed now\./);
    expect(when({ ...family, visaCurrent: false, visaFinalAction: reading }, { household: true })).toBeNull();
  });
});
