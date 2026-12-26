/**
 * A request for evidence its own form's decision ended asks for nothing anywhere: every reader takes the one rule
 * (convex/lib/perm/openRequests.ts).
 */
import { describe, expect, it } from "vitest";

import { calendarSyncCase } from "@convex/lib/caseDates";
import { determineReopenStatus, projectCaseForCard } from "@convex/lib/caseListHelpers";
import { o1RfeWaiting } from "@convex/lib/o1Road";
import { buildDeadlineInput, calculateAutoStatus, casePremium, extractActiveDeadlines, shownProgress } from "@/lib/perm";
import { requestEntryProblems } from "@convex/lib/perm/validators/requestEntries";
import { workVisaDeadlines } from "@convex/lib/perm/deadlines/workVisaDeadlines";
import { calculateNextAction } from "@/components/cases/detail/next-up-section.utils";
import { roadDeadlines } from "@/lib/greenCard/doNow";
import { stepSentChoices } from "@/lib/myCase/stepRfe";
import { extractMilestones } from "@/lib/timeline/milestones";

const TODAY = "2026-12-25";
const DUE = "2027-03-04";
const asked = (form?: string, more: object = {}) => ({ id: "r1", ...(form ? { form } : {}), receivedDate: "2026-12-10", responseDueDate: DUE, createdAt: 1, ...more });

/** The family case it was found on: the petition approved after its request, which nobody marked answered. */
const waiting = { _id: "c1", caseBasis: "family", familyCategory: "F2A", caseStatus: "i130", progressStatus: "rfi_rfe", i130FilingDate: "2025-01-05", rfeEntries: [asked("I-130")] };
const approved = { ...waiting, i130ApprovalDate: "2026-12-20" };
const rfi = { _id: "c2", caseStatus: "eta9089", progressStatus: "rfi_rfe", eta9089FilingDate: "2025-01-05", rfiEntries: [asked()] };
const certified = { ...rfi, eta9089CertificationDate: "2026-12-20" };
const onH1b = { caseType: "h1b", h1bFilingDate: "2026-04-01", rfeEntries: [asked("I-129")] };

const answers = (c: object) => roadDeadlines(c as never, TODAY).filter((d) => d.what.startsWith("Answer"));
const deadlines = (c: object) => extractActiveDeadlines(buildDeadlineInput(c as never), TODAY).filter((d) => d.type === "rfe_due" || d.type === "rfi_due");
const card = (c: object) => projectCaseForCard({ _creationTime: 0, updatedAt: 0, employerName: "", positionTitle: "", ...c } as never, TODAY);

describe("a request its form's decision ended", () => {
  it.each([
    ["USCIS's, on an approved I-130", waiting, approved],
    ["DOL's, on a certified PERM", rfi, certified],
  ])("%s isn't something to do, a deadline or a line on the timeline", (_name, before, after) => {
    expect(answers(before)).toHaveLength(1);
    expect(answers(after)).toEqual([]);
    expect(deadlines(before)).toHaveLength(1);
    expect(deadlines(after)).toEqual([]);
    const due = (c: object) => extractMilestones(c as never).filter((m) => /^rf[ei]Deadline/.test(m.field));
    expect(due(before)).toHaveLength(1);
    expect(due(after)).toEqual([]);
  });

  it("isn't open on the case's card, whose chip stops saying a request waits though the case still stores that", () => {
    expect(card(waiting)).toMatchObject({ hasActiveRfe: true, progressStatus: "rfi_rfe" });
    expect(card(approved)).toMatchObject({ hasActiveRfe: false, progressStatus: "approved" });
    expect(card(rfi)).toMatchObject({ hasActiveRfi: true, progressStatus: "rfi_rfe" });
    expect(card(certified)).toMatchObject({ hasActiveRfi: false, progressStatus: "filed" });
    // A stage set by hand is the person's own word.
    expect(shownProgress({ ...approved, progressStatusOverride: true } as never, TODAY).progressStatus).toBe("rfi_rfe");
  });

  it("doesn't hold the stage", () => {
    expect(calculateAutoStatus(waiting as never)).toEqual({ caseStatus: "i130", progressStatus: "rfi_rfe" });
    expect(calculateAutoStatus(approved as never)).toEqual({ caseStatus: "i130", progressStatus: "approved" });
    expect(calculateAutoStatus(certified as never)).toEqual({ caseStatus: "i140", progressStatus: "working" });
  });

  it("stays ended when a denied case is reopened", () => {
    const denied = { i140FilingDate: "2026-01-05", i140DenialDate: "2026-12-20", rfeEntries: [asked()] };
    expect(determineReopenStatus(denied as never)).toEqual({ caseStatus: "i140", progressStatus: "filed" });
  });

  it("leaves the calendar and the next step", () => {
    expect(calendarSyncCase({ ...waiting, _creationTime: 0 } as never).rfeEntries).toHaveLength(1);
    expect(calendarSyncCase({ ...approved, _creationTime: 0 } as never).rfeEntries).toEqual([]);
    expect(calendarSyncCase({ ...certified, _creationTime: 0 } as never).rfiEntries).toEqual([]);
    expect(calculateNextAction(waiting as never)?.action).toBe("Respond to RFE");
    expect(calculateNextAction(approved as never)?.action).not.toBe("Respond to RFE");
    expect(calculateNextAction(certified as never)?.action).not.toBe("Respond to RFI");
  });

  it("is over on an H-1B's own petition, and one that came after the approval, on an extension, isn't", () => {
    const due = (c: object) => workVisaDeadlines(c as never, TODAY).filter((d) => d.type === "rfe_due");
    expect(due(onH1b)).toHaveLength(1);
    expect(due({ ...onH1b, h1bApprovalDate: "2026-12-20" })).toEqual([]);
    expect(due({ ...onH1b, h1bApprovalDate: "2026-05-20" })).toHaveLength(1);
  });

  it("stops an O-1's note and its premium clock's wait, on the decision's own day too", () => {
    const o1 = { caseBasis: "o1", o1Premium: "yes", o1FilingDate: "2026-12-01", rfeEntries: [asked("I-129")] };
    expect(o1RfeWaiting(o1 as never)).toBe("2026-12-10");
    expect(casePremium(o1 as never, TODAY)?.clock.phase).toBe("stopped");
    const decided = { ...o1, o1ApprovalDate: "2026-12-10" };
    expect(o1RfeWaiting(decided as never)).toBeNull();
    expect(casePremium(decided as never, TODAY)?.clock.phase).toBe("decided");
    // The two days kept from before a request was an entry.
    const older = { caseBasis: "o1", o1FilingDate: "2026-12-01", o1RfeIssuedDate: "2026-12-10" };
    expect(o1RfeWaiting(older as never)).toBe("2026-12-10");
    expect(o1RfeWaiting({ ...older, o1DenialDate: "2026-12-12" } as never)).toBeNull();
  });

  it("doesn't stand in the way of the next one, in a save or on the step", () => {
    const next = asked("I-130", { id: "r2", receivedDate: "2026-12-22" });
    expect(requestEntryProblems({ ...waiting, rfeEntries: [asked("I-130"), next] } as never)).toHaveLength(1);
    expect(requestEntryProblems({ ...approved, rfeEntries: [asked("I-130"), next] } as never)).toEqual([]);
    // An update sends the entries alone: the decision is on the case it's saved to.
    expect(requestEntryProblems({ rfeEntries: [asked("I-130"), next] } as never, approved as never)).toEqual([]);
    const h1bNext = { ...onH1b, h1bApprovalDate: "2026-12-20", h1bExtensionFilingDate: "2026-12-22" };
    expect(stepSentChoices("I-129", h1bNext)).toEqual(["rfe", "deny"]);
  });

  it("a notice of intent to revoke stays due after the approval it's about", () => {
    const c = { ...approved, rfeEntries: [asked("I-130", { notice: "revoke", receivedDate: "2026-12-10" })] };
    expect(answers(c)).toHaveLength(1);
    expect(deadlines(c)).toHaveLength(1);
  });
});
