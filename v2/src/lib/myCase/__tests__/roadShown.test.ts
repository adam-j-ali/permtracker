/**
 * Not every green card has a wage request or PERM: the person's own road with no kind, no category and nothing from
 * DOL's side starts at the petition, and asks what the case is for before anything else. A firm's case keeps PERM.
 */
import { describe, expect, it } from "vitest";
import { calculateAutoStatus, caseRoadShown, firstStageOf } from "@/lib/perm";
import { caseRoadView } from "@/lib/caseRoadView";
import { myCaseRoad } from "../road";

describe("the road a person's own case is drawn on", () => {
  it("starts at the petition when nothing says PERM", () => {
    expect(caseRoadShown({ ownRoad: true } as never)).toBe("petition");
    expect(caseRoadShown({ ownRoad: true, i140ReceiptNumber: "IOE0000000086" } as never)).toBe("petition");
    expect(caseRoadView({ ownRoad: true, caseStatus: "pwd" } as never).map((s) => [s.id, s.state])[0]).toEqual(["i140", "now"]);
  });

  it("walks PERM once the person picks a job-based green card, a PERM category, or saves anything from DOL's side", () => {
    expect(caseRoadShown({ ownRoad: true, caseBasis: "employment" } as never)).toBe("perm");
    expect(caseRoadShown({ ownRoad: true, ebCategory: "EB-3" } as never)).toBe("perm");
    expect(caseRoadShown({ ownRoad: true, pwdCaseNumber: "P-100-26001-123456" } as never)).toBe("perm");
    expect(caseRoadShown({ ownRoad: true, caseNumber: "G-100-26089-740589" } as never)).toBe("perm");
  });

  it("reads the zero and the empty list every new case is made with as nothing saved", () => {
    expect(caseRoadShown({ ownRoad: true, recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [] } as never)).toBe("petition");
    expect(caseRoadShown({ ownRoad: true, recruitmentApplicantsCount: 3 } as never)).toBe("perm");
  });

  it("keeps a firm's case on PERM when no category is picked", () => {
    expect(caseRoadShown({} as never)).toBe("perm");
  });

  it("asks what the case is for first on an empty road of one's own, and never once it holds anything", () => {
    expect(myCaseRoad({ ownRoad: true }).ask).toMatchObject({ kind: "goal", question: "What is this case for?" });
    expect(myCaseRoad({ ownRoad: true }, { skip: new Set(["goal"]) }).ask?.kind).not.toBe("goal");
    expect(myCaseRoad({ ownRoad: true, i140ReceiptNumber: "IOE0000000086" }).ask?.kind).not.toBe("goal");
    expect(myCaseRoad({ ownRoad: true, caseBasis: "employment" }).ask).toMatchObject({ kind: "category" });
    expect(myCaseRoad({ ownRoad: true }).steps[0]!.key).toBe("petition");
  });

  it("gives an empty road of one's own the I-140 as its stage, and a firm's empty case the wage request", () => {
    expect(calculateAutoStatus({ ownRoad: true } as never).caseStatus).toBe("i140");
    expect(firstStageOf({ ownRoad: true } as never)).toBe("i140");
    expect(calculateAutoStatus({} as never).caseStatus).toBe("pwd");
    expect(calculateAutoStatus({ ownRoad: true, pwdFilingDate: "2026-03-01" } as never).caseStatus).toBe("pwd");
  });
});
