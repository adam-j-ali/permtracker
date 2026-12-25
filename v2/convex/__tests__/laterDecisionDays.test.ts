/**
 * The five days decided after a filing is in (lib/laterDecisions.ts): how long each leaves to answer it, what it ends,
 * what a save takes while the switch is on and off, and who sees it on a case whose kind is the person's own.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { extractCalendarEvents, getDefaultCalendarPreferences } from "../lib/calendarEventExtractor";
import { calendarSyncCase } from "../lib/caseDates";
import { clientCaseView } from "../lib/clientCaseLinks";
import { recordedApprovals } from "../lib/congratsNote";
import { LATER_DECISION_FIELDS, laterDecisionOffered, laterDecisionProblems, laterDecisionsRefused, petitionRevokedOn, type LaterDecisionField } from "../lib/laterDecisions";
import { deniedFiling } from "../lib/perm/calculators/deniedFiling";
import { deniedPetition } from "../lib/perm/calculators/deniedPetition";
import { denialStanding } from "../lib/perm/calculators/denialReview";
import { extractActiveDeadlines } from "../lib/perm/deadlines";
import { buildDeadlineInput } from "../lib/perm/deadlines/buildDeadlineInput";
import { PERSONAL_ONLY_BASES, withoutPersonalOnlyDetails } from "../lib/perm/greenCard";
import { calculateAutoStatus } from "../lib/perm/statusCalculation";

const state = vi.hoisted(() => ({ open: true }));
vi.mock("../lib/laterDecisions", async (original) => {
  const real = await original<typeof import("../lib/laterDecisions")>();
  return {
    ...real,
    get LATER_DECISIONS_OPEN() {
      return state.open;
    },
  };
});
setupSchedulerTests();
beforeEach(() => {
  state.open = true;
});

const TODAY = "2026-12-24";
const status = (c: object) => calculateAutoStatus(c as never);
const due = (c: object) => extractActiveDeadlines(buildDeadlineInput(c as never), TODAY);
const request = (form: string, notice?: "revoke") => ({ id: "r1", form, ...(notice ? { notice } : {}), receivedDate: "2026-11-02", responseDueDate: "2027-01-11", createdAt: 1 });

describe("how long a decision leaves", () => {
  // Counted by hand from a decision of Tuesday, Dec 1 2026: 15 days is Wed Dec 16, 18 is Sat Dec 19 (so Mon Dec 21),
  // 30 is Thu Dec 31, 33 is Sun Jan 3 2027 (so Mon Jan 4).
  const on = "2026-12-01";
  it("gives a revoked immigrant petition 15 days to appeal, 18 by mail, and a motion 30 and 33", () => {
    for (const c of [{ i140ApprovalDate: "2026-06-01" }, { caseBasis: "family", i130ApprovalDate: "2026-06-01" }]) {
      expect(deniedPetition({ ...c, petitionRevokedDate: on } as never)).toMatchObject({
        revoked: true, deniedOn: on, due: "2026-12-16", dueIfMailed: "2026-12-21", motion: { due: "2026-12-31", dueIfMailed: "2027-01-04" },
      });
    }
    expect(deniedPetition({ i140DenialDate: on })).toMatchObject({ revoked: false, due: "2026-12-31", dueIfMailed: "2027-01-04" });
  });

  it("gives a revoked H-1B, H-2 or O-1 petition, a denied H-2 petition and a denied permit 30 and 33", () => {
    const last = { due: "2026-12-31", dueIfMailed: "2027-01-04" };
    const h1b = { caseType: "h1b", h1bApprovalDate: "2026-06-01", petitionRevokedDate: on };
    const h2 = { caseType: "h2a", h2PetitionApprovalDate: "2026-06-01", petitionRevokedDate: on };
    const o1 = { caseBasis: "o1", o1ApprovalDate: "2026-06-01", petitionRevokedDate: on };
    for (const c of [h1b, h2, o1]) expect(deniedFiling(c as never)).toMatchObject({ form: "I-129", review: "appeal", revoked: true, last });
    expect(deniedFiling({ caseType: "cw1", h2PetitionDenialDate: on } as never)).toMatchObject({ form: "I-129", review: "appeal", last });
    expect(deniedFiling({ eadDenialDate: on } as never, "ead")).toMatchObject({ form: "I-765", review: "motion", last });
    expect(deniedFiling({ apDenialDate: on } as never, "ap")).toMatchObject({ form: "I-131", review: "motion", last });
  });

  it("is over once an approval comes after it", () => {
    const c = { i140ApprovalDate: "2026-12-10", petitionRevokedDate: on };
    expect(petitionRevokedOn(c)).toBeNull();
    expect(deniedPetition(c)).toBeNull();
    expect(deniedFiling({ eadDenialDate: on, eadApprovalDate: "2026-12-10" } as never, "ead")).toBeNull();
  });
});

describe("what a decision ends", () => {
  it("a revocation: the approved stage, and the notice's own reminder, never another request's", () => {
    const approved = { i140FilingDate: "2026-01-05", i140ApprovalDate: "2026-06-01" };
    const revoked = { ...approved, petitionRevokedDate: "2026-12-01" };
    expect(status(approved).progressStatus).toBe("approved");
    expect(status(revoked)).toEqual({ caseStatus: "i140", progressStatus: "working" });
    expect(due({ ...approved, rfeEntries: [request("I-140", "revoke")] })).toHaveLength(1);
    expect(due({ ...revoked, rfeEntries: [request("I-140", "revoke")] })).toEqual([]);
    expect(status({ ...revoked, rfeEntries: [request("I-140", "revoke")] }).progressStatus).toBe("working");
    // A notice that came after it is about a later approval.
    expect(due({ ...revoked, rfeEntries: [{ ...request("I-140", "revoke"), receivedDate: "2026-12-15" }] })).toHaveLength(1);
    expect(due({ ...revoked, i485FilingDate: "2026-07-01", rfeEntries: [request("I-485")] }).some((d) => d.type === "rfe_due")).toBe(true);
  });

  it("a denied work permit: the reminder of a request on it, and nothing on the I-485", () => {
    const c = { i140FilingDate: "2026-01-05", i140ApprovalDate: "2026-06-01", i485FilingDate: "2026-07-01", eadFilingDate: "2026-07-01", rfeEntries: [request("I-765")] };
    const asked = (x: object) => due(x).filter((d) => d.type === "rfe_due").length;
    expect(asked(c)).toBe(1);
    expect(asked({ ...c, eadDenialDate: "2026-12-01" })).toBe(0);
    expect(asked({ ...c, eadDenialDate: "2026-12-01", eadApprovalDate: "2026-12-10" })).toBe(0);
    expect(asked({ ...c, eadDenialDate: "2026-12-01", rfeEntries: [request("I-485")] })).toBe(1);
  });

  it("BALCA's decision: the wait, without saying which way it went, until DOL's record or a certification does", () => {
    const at = { eta9089FilingDate: "2025-01-06", eta9089DenialDate: "2026-02-02", eta9089BalcaRequestDate: "2026-02-20" };
    const decided = { ...at, eta9089BalcaDecisionDate: "2026-12-01" };
    expect([denialStanding(at), denialStanding(decided)]).toEqual(["at-balca", "balca-decided"]);
    expect(status(at)).toEqual({ caseStatus: "eta9089", progressStatus: "under_review" });
    expect(status(decided)).toEqual({ caseStatus: "eta9089", progressStatus: "working" });
    expect(denialStanding({ ...decided, eta9089CertificationDate: "2026-12-15" })).toBeNull();
    expect(due(decided)).toEqual([]);
  });

  it("never congratulates on an approval that's been revoked", () => {
    const now = Date.parse("2026-12-24T17:00:00Z");
    const c = { i140ApprovalDate: "2026-12-20", i140ReceiptNumber: "IOE0000000012" };
    expect(recordedApprovals(null, c, now)).toHaveLength(1);
    expect(recordedApprovals(null, { ...c, petitionRevokedDate: "2026-12-22" }, now)).toEqual([]);
  });
});

describe("saving one", () => {
  it("is refused while the switch is off, a day the case holds is kept, and a clear is taken", async () => {
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const base = { employerName: "Road", positionTitle: "Engineer", i140FilingDate: "2026-01-05", i140ApprovalDate: "2026-06-01" };
    state.open = false;
    await expect(me.mutation(api.cases.create, { ...base, petitionRevokedDate: "2026-12-01" })).rejects.toThrow(/can't be kept/);
    const id = await me.mutation(api.cases.create, base);
    const save = (more: object) => me.mutation(api.cases.update, { id, ...more } as never);
    const held = async () => (await t.run((ctx) => ctx.db.get(id)))!;
    await expect(save({ petitionRevokedDate: "2026-12-01" })).rejects.toThrow(/can't be kept/);
    state.open = true;
    await expect(save({ petitionRevokedDate: "2026-05-01" })).rejects.toThrow(/before the day the petition was approved/);
    await expect(save({ h2PetitionDenialDate: "2026-12-01" })).rejects.toThrow(/doesn't hold that day/);
    await save({ petitionRevokedDate: "2026-12-01" });
    expect(await held()).toMatchObject({ petitionRevokedDate: "2026-12-01", progressStatus: "working" });
    state.open = false;
    await save({ petitionRevokedDate: "2026-12-01", positionTitle: "Senior Engineer" });
    await save({ petitionRevokedDate: null });
    expect((await held()).petitionRevokedDate).toBeUndefined();
    expect((await held()).progressStatus).toBe("approved");
    await finishScheduledFunctions(t);
  });

  it("takes a real day that has come, on a kind of case that can have it", () => {
    const said = (c: object) => laterDecisionProblems(c as never, TODAY).map((p) => p.message);
    expect(said({ eadDenialDate: "2026-12-25" })).toEqual(["This day hasn't come yet"]);
    expect(said({ eadDenialDate: "2026-02-30" })).toEqual(["This needs a real day (YYYY-MM-DD)"]);
    expect(said({ eadDenialDate: "2026-12-24", eadFilingDate: "2026-12-24" })).toEqual([]);
    const takes = (f: LaterDecisionField, kind: object) => laterDecisionsRefused({ [f]: "2026-12-01" }, true, kind as never) === null;
    const kinds = { perm: {}, noPerm: { ebCategory: "EB-1A" }, family: { caseBasis: "family" }, asylum: { caseBasis: "asylum" }, tps: { caseBasis: "tps" }, k1: { caseBasis: "k1" }, o1: { caseBasis: "o1" }, n400: { caseBasis: "n400" }, h1b: { caseType: "h1b" }, h2b: { caseType: "h2b" } };
    const taken = (f: LaterDecisionField) => Object.entries(kinds).filter(([, k]) => takes(f, k)).map(([name]) => name);
    expect(taken("petitionRevokedDate")).toEqual(["perm", "noPerm", "family", "o1", "h1b", "h2b"]);
    expect(taken("eadDenialDate")).toEqual(["perm", "noPerm", "family", "asylum", "tps", "k1"]);
    expect(taken("apDenialDate")).toEqual(["perm", "noPerm", "family", "asylum", "k1"]);
    expect(taken("eta9089BalcaDecisionDate")).toEqual(["perm"]);
    expect(taken("h2PetitionDenialDate")).toEqual(["h2b"]);
  });
});

describe("the question", () => {
  it("waits for the step that can have it, and an approval alone never brings a revocation to the person's road", () => {
    const approved = { i140FilingDate: "2026-01-05", i140ApprovalDate: "2026-06-01" };
    const warned = { ...approved, rfeEntries: [request("I-140", "revoke")] };
    const asks = (field: LaterDecisionField, c: object, by: "form" | "road" = "road", open = true) => laterDecisionOffered(field, c, by, open);
    expect([asks("petitionRevokedDate", approved), asks("petitionRevokedDate", approved, "form"), asks("petitionRevokedDate", warned)]).toEqual([false, true, true]);
    expect([asks("eadDenialDate", {}), asks("eadDenialDate", { eadFilingDate: "2026-07-01" }), asks("eadDenialDate", { eadFilingDate: "2026-07-01", eadApprovalDate: "2026-09-01" })]).toEqual([false, true, false]);
    expect([asks("eta9089BalcaDecisionDate", { eta9089DenialDate: "2026-02-02" }), asks("eta9089BalcaDecisionDate", { eta9089BalcaRequestDate: "2026-02-20" })]).toEqual([false, true]);
    expect([asks("h2PetitionDenialDate", { caseType: "h2b" }), asks("h2PetitionDenialDate", { caseType: "h2b", h2PetitionFilingDate: "2026-07-01" })]).toEqual([false, true]);
    // Off: only a day the case already holds shows.
    expect([asks("petitionRevokedDate", warned, "form", false), asks("petitionRevokedDate", { ...approved, petitionRevokedDate: "2026-12-01" }, "road", false)]).toEqual([false, true]);
  });
});

describe("who sees one", () => {
  const LABELS = { employerName: "Road", positionTitle: "", beneficiaryIdentifier: "", isProfessionalOccupation: false, rfiEntries: [], rfeEntries: [], additionalRecruitmentMethods: [], calendarSyncEnabled: true };
  const days = Object.fromEntries(LATER_DECISION_FIELDS.map((f) => [f, "2026-12-01"]));
  const held = (c: object) => LATER_DECISION_FIELDS.filter((f) => (c as Record<string, unknown>)[f]);

  it.each([...PERSONAL_ONLY_BASES])("%s: the person alone", (caseBasis) => {
    const c = { ...LABELS, caseBasis, ...days };
    expect(held(withoutPersonalOnlyDetails(c))).toEqual([]);
    expect(held(clientCaseView(c as never))).toEqual([]);
  });

  it("reaches its owner's own timeline and calendar, without a day kept from an earlier kind of case", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User 1");
    const id = await user.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
    await t.run((ctx) => ctx.db.patch(id, { caseType: "h2b" as const, ...days }));
    const [row] = await user.query(api.timeline.getCasesForTimeline, {});
    const [cal] = await user.query(api.calendar.getCalendarEvents, {});
    for (const r of [row!, cal!]) {
      expect(held(r)).toEqual(["petitionRevokedDate", "h2PetitionDenialDate"]);
      expect(r.ownDates?.map((d) => d.label)).toEqual(["Approval revoked", "Petition denied by USCIS"]);
    }
    await finishScheduledFunctions(t);
  });

  it("goes to the assistant and a firm's client page on an employer's or a family petition, and never to a calendar outside the app", () => {
    for (const more of [{}, { caseBasis: "family" }]) {
      const c = { ...LABELS, ...more, ...days };
      expect(held(withoutPersonalOnlyDetails(c))).toEqual([...LATER_DECISION_FIELDS]);
      expect(held(clientCaseView(c as never))).toEqual(["petitionRevokedDate", "eadDenialDate", "apDenialDate", "eta9089BalcaDecisionDate"]);
      const events = extractCalendarEvents(calendarSyncCase({ _id: "c1", ...c } as never), getDefaultCalendarPreferences(), TODAY).events;
      expect(events.filter((e) => e.date === "2026-12-01")).toEqual([]);
    }
  });
});
