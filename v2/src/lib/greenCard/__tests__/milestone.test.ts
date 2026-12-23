import { describe, expect, it } from "vitest";

import { caseRoadView } from "@/lib/caseRoadView";
import { pictureAlt } from "@/lib/timelinePicture";
import { milestoneFor, milestonePicture, waitShareLine, type Milestone, MILESTONE_RECENT_DAYS, type MilestoneRoadStep } from "../milestone";

/**
 * A step on the person's own road that just cleared is said once: only an agency's decision, only one dated in the last
 * few weeks, never on the first look, and the furthest along when several clear at once.
 */

const TODAY = "2026-12-14";

const PERM_WAITING = {
  caseStatus: "eta9089",
  pwdFilingDate: "2025-10-06",
  pwdDeterminationDate: "2026-01-21",
  jobOrderStartDate: "2026-02-02",
  recruitmentEndDate: "2026-03-10",
  eta9089FilingDate: "2026-04-14",
};
const roadOf = (fields: Record<string, unknown>): MilestoneRoadStep[] => caseRoadView({ caseBasis: "employment", ...fields } as never);
const waiting = roadOf(PERM_WAITING);
const certified = roadOf({ ...PERM_WAITING, caseStatus: "i140", eta9089CertificationDate: "2026-12-04" });
const seenWhileWaiting = { done: waiting.filter((s) => s.state === "done").map((s) => s.id), open: null };

describe("milestoneFor", () => {
  it("only records what's done on the first look", () => {
    // Act
    const { show, keep } = milestoneFor(null, certified, TODAY);
    // Assert
    expect(show).toBeNull();
    expect(keep.done).toContain("perm");
  });

  it("says the PERM certified ten days ago, with its days and the next step", () => {
    // Act
    const { show, keep } = milestoneFor(seenWhileWaiting, certified, TODAY);
    // Assert
    expect(show).toMatchObject({ id: "perm", title: "PERM certified", started: "2026-04-14", ended: "2026-12-04", days: 234 });
    expect(show?.next?.id).toBe("i140");
    expect(keep).toEqual({ done: expect.arrayContaining(["perm", "pwd", "recruitment"]), open: "perm" });
  });

  it("celebrates nothing when a number fills in a step decided long ago", () => {
    // Arrange: the person last looked at an empty road, then added a number whose PERM was certified in March
    const old = roadOf({ ...PERM_WAITING, caseStatus: "i140", eta9089CertificationDate: "2026-03-01" });
    // Act
    const { show } = milestoneFor({ done: [], open: null }, old, TODAY);
    // Assert
    expect(show).toBeNull();
  });

  it(`stops celebrating ${MILESTONE_RECENT_DAYS} days after the decision`, () => {
    const at = (ended: string) => milestoneFor(seenWhileWaiting, roadOf({ ...PERM_WAITING, caseStatus: "i140", eta9089CertificationDate: ended }), TODAY).show;
    expect(at("2026-10-30")?.id).toBe("perm");
    expect(at("2026-10-29")).toBeNull();
  });

  it("never fires for a step the person finished themselves (recruitment), nor for a decision dated ahead", () => {
    // Arrange: the last look was before recruitment ended
    const before = roadOf({ ...PERM_WAITING, caseStatus: "recruitment", recruitmentEndDate: undefined, eta9089FilingDate: undefined });
    const seen = { done: before.filter((s) => s.state === "done").map((s) => s.id), open: null };
    const after = roadOf({ ...PERM_WAITING, recruitmentEndDate: "2026-12-10", eta9089FilingDate: undefined, caseStatus: "eta9089" });
    const ahead = roadOf({ ...PERM_WAITING, caseStatus: "i140", eta9089CertificationDate: "2026-12-20" });
    // Act + Assert
    expect(milestoneFor(seen, after, TODAY).show).toBeNull();
    expect(milestoneFor(seenWhileWaiting, ahead, TODAY).show).toBeNull();
  });

  it("names the furthest step when several clear at once", () => {
    // Arrange: the PERM certified and the I-140 approved, both since the last look
    const both = roadOf({ ...PERM_WAITING, caseStatus: "i140", eta9089CertificationDate: "2026-11-20", i140FilingDate: "2026-11-25", i140ApprovalDate: "2026-12-09" });
    // Act
    const { show } = milestoneFor(seenWhileWaiting, both, TODAY);
    // Assert
    expect(show?.id).toBe("i140");
  });

  it("keeps a milestone shown until it's closed, then says it no more", () => {
    const first = milestoneFor(seenWhileWaiting, certified, TODAY);
    const again = milestoneFor(first.keep, certified, TODAY);
    expect(again.show?.id).toBe("perm");
    const closed = milestoneFor({ done: again.keep.done, open: null }, certified, TODAY);
    expect(closed.show).toBeNull();
  });
});

describe("milestonePicture", () => {
  it("draws the step and its days, counted to certification, with no case number", () => {
    // Arrange
    const m = milestoneFor(seenWhileWaiting, certified, TODAY).show!;
    // Act
    const card = milestonePicture(m);
    const alt = pictureAlt(card);
    // Assert
    expect(card.form).toBe("PERM");
    expect(card.name).toBe("Certified in about 8 months");
    expect(alt).toContain("234 days from filing to certification");
    expect(JSON.stringify(card)).not.toMatch(/G-100/);
  });
});

describe("waitShareLine", () => {
  const of = (id: string, name: string, days: number | null): Milestone => ({ id, title: name, name, started: null, ended: "2026-12-04", days, next: null });

  it("words a PERM certification around the wait and DOL's dated month", () => {
    expect(waitShareLine(of("perm", "PERM", 214), { month: "May 2026", asOf: "December 5, 2026" })).toBe(
      "My PERM was certified after 7 months. DOL is at May 2026 filings, as of December 5, 2026. https://permtracker.app/perm-queue",
    );
  });

  it("words an I-140 approval in days under two months, with no DOL month", () => {
    expect(waitShareLine(of("i140", "I-140", 15), { month: "May 2026", asOf: "December 5, 2026" })).toBe(
      "My I-140 was approved after 15 days. https://permtracker.app/uscis-processing-times/i-140",
    );
  });

  it("words an I-485 approval, leaving the wait out when the filing day isn't known", () => {
    expect(waitShareLine(of("i485", "I-485", null))).toBe("My I-485 was approved. https://permtracker.app/uscis-processing-times/i-485");
    expect(waitShareLine(of("card", "Green card", 90))).toBeNull();
  });
});
