/**
 * The road on a case that holds a number and no day: a wage request's number puts it at the wage request, a PERM number
 * in either box at the PERM, and an office's own reference says nothing.
 */
import { describe, expect, it } from "vitest";

import { holdsPermNumber } from "@convex/lib/dolCaseNumber";
import { caseRoadView, nowStepLabel, ownKindTag } from "@convex/lib/road/caseRoadView";
import { myCaseRoad } from "@/lib/myCase/road";

const PERM_NUMBER = "G-100-26001-123456";
const WAGE_NUMBER = "P-100-26001-123456";
const RECEIPT = "IOE0000000021";

const states = (c: object) => Object.fromEntries(caseRoadView({ caseStatus: "pwd", progressStatus: "filed", ...c } as never).map((s) => [s.id, s.state]));
const mine = (c: object) => myCaseRoad({ caseStatus: "pwd", progressStatus: "filed", caseBasis: "employment", ebCategory: "EB-2", ...c } as never);
const mineStates = (c: object) => Object.fromEntries(mine(c).steps.map((s) => [s.key, s.state]));

describe("the road read from a number", () => {
  it("is at the wage request while the DOL case number box holds that request's number", () => {
    for (const c of [{ caseNumber: WAGE_NUMBER }, { caseNumber: WAGE_NUMBER, pwdCaseNumber: WAGE_NUMBER, pwdFilingDate: "2026-01-05" }]) {
      expect(states(c)).toMatchObject({ pwd: "now", recruitment: "ahead", perm: "ahead" });
      expect(mineStates(c)).toMatchObject({ pwd: "now", perm: "ahead" });
    }
  });

  it("reads nothing from an office's own reference", () => {
    expect(states({ caseNumber: "ACME-2026-14" })).toMatchObject({ pwd: "now", perm: "ahead" });
    expect(states({ caseNumber: "ACME-2026-14", pwdFilingDate: "2026-01-05" })).toMatchObject({ pwd: "now", recruitment: "ahead", perm: "ahead" });
  });

  it("is at the PERM with a PERM number in either box, the steps before it done", () => {
    for (const c of [{ caseNumber: PERM_NUMBER }, { eta9089CaseNumber: PERM_NUMBER }, { caseNumber: "A-23043-00641" }]) {
      expect(states(c)).toMatchObject({ pwd: "done", recruitment: "done", perm: "now", i140: "ahead" });
      expect(mineStates(c)).toMatchObject({ pwd: "done", perm: "now" });
    }
    expect(holdsPermNumber({ caseNumber: "A-23043-00641" })).toBe(true);
  });

  it("is past the PERM once DOL's live status certifies its number, and a wage request's status never does", () => {
    expect(states({ caseNumber: PERM_NUMBER, liveStatus: "CERTIFIED" })).toMatchObject({ perm: "done", i140: "now" });
    expect(states({ caseNumber: WAGE_NUMBER, liveStatus: "CERTIFIED" })).toMatchObject({ pwd: "now", perm: "ahead" });
  });

  it("names the step the header, the emails and the chat say", () => {
    expect(nowStepLabel({ caseStatus: "pwd", progressStatus: "filed", caseNumber: WAGE_NUMBER } as never)).toBe(
      nowStepLabel({ caseStatus: "pwd", progressStatus: "filed", pwdFilingDate: "2026-01-05" } as never),
    );
  });
});

describe("the person's own road", () => {
  const certified = { caseNumber: PERM_NUMBER, liveStatus: "CERTIFIED" };

  it("asks for the certification day until the I-140 is known by its day, its receipt or its receipt day", () => {
    expect(mine(certified).ask?.field).toBe("eta9089CertificationDate");
    for (const held of [{ i140FilingDate: "2026-06-01" }, { i140ReceiptDate: "2026-06-03" }, { i140ReceiptNumber: RECEIPT }]) {
      expect(mine({ ...certified, ...held }).ask?.field).not.toBe("eta9089CertificationDate");
    }
  });

  it("drops the wage determination's last day once a PERM number is on the case", () => {
    const shown = (c: object) => mine({ pwdDeterminationDate: "2026-01-05", pwdExpirationDate: "2026-06-30", ...c }).steps.some((s) => s.dates.some((d) => d.field === "pwdExpirationDate"));
    expect(shown({})).toBe(true);
    expect(shown({ caseNumber: "ACME-2026-14" })).toBe(true);
    expect(shown({ eta9089CaseNumber: PERM_NUMBER })).toBe(false);
  });
});

it("an asylum case with an I-485 receipt is tagged by its stage, and one with only a work permit receipt by its kind", () => {
  expect(ownKindTag({ caseBasis: "asylum" })).toBe("Asylum");
  expect(ownKindTag({ caseBasis: "asylum", eadReceiptNumber: RECEIPT })).toBe("Asylum");
  expect(ownKindTag({ caseBasis: "asylum", i485ReceiptNumber: RECEIPT })).toBeNull();
  expect(ownKindTag({ caseBasis: "asylum", i485ReceiptDate: "2026-06-01" })).toBeNull();
});
