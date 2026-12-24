/**
 * A notice of intent to deny or to revoke, kept as one of the case's rfeEntries: due the day it prints and never a day
 * we work out, reminded like a request for evidence, and the person's own alone on a kind of case that is.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { savingStepRfe, stepRfeProblems, stepSentChoices } from "../../src/lib/myCase/stepRfe";
import { api, internal } from "../_generated/api";
import { extractCalendarEvents, getDefaultCalendarPreferences } from "../lib/calendarEventExtractor";
import { formatEventTitle } from "../lib/calendarHelpers";
import { calendarSyncCase } from "../lib/caseDates";
import { clientCaseView } from "../lib/clientCaseLinks";
import { formatDeadlineType } from "../lib/digestHelpers";
import { generateNotificationTitle } from "../lib/notificationHelpers";
import { copiesByCase } from "../lib/reminderRecipients";
import { addDaysToISO } from "../lib/dateValidation";
import { easternDay } from "../lib/time";
import { extractActiveDeadlines } from "../lib/perm/deadlines";
import { buildDeadlineInput } from "../lib/perm/deadlines/buildDeadlineInput";
import { PERSONAL_ONLY_BASES, withoutPersonalOnlyDetails } from "../lib/perm/greenCard";
import { isOwnFilingRequest, type RfeEntryForm } from "../lib/perm/rfeForms";
import { calculateAutoStatus } from "../lib/perm/statusCalculation";
import { validateRFE } from "../lib/perm/validators/rfe";
import { importableRequests, requestEntryProblems } from "../lib/perm/validators/requestEntries";

const state = vi.hoisted(() => ({ open: true }));
vi.mock("../lib/laterDecisions", async (original) => ({
  ...(await original<object>()),
  get LATER_DECISIONS_OPEN() {
    return state.open;
  },
}));
setupSchedulerTests();
beforeEach(() => {
  state.open = true;
});

const TODAY = "2026-12-24";
const entry = (form: RfeEntryForm, notice?: "deny" | "revoke", more = {}) => ({ id: "r1", form, ...(notice ? { notice } : {}), receivedDate: "2026-12-10", responseDueDate: "2027-01-11", createdAt: 1, ...more });
const due = (c: object) => extractActiveDeadlines(buildDeadlineInput(c as never), TODAY).filter((d) => d.type === "rfe_due");

describe("a notice's deadline", () => {
  it.each([
    ["an I-140's intent to deny", { i140FilingDate: "2026-06-01", rfeEntries: [entry("I-140", "deny")] }, "Intent to deny response due"],
    ["an approved I-140's intent to revoke", { i140FilingDate: "2026-01-05", i140ApprovalDate: "2026-06-01", rfeEntries: [entry("I-140", "revoke")] }, "Intent to revoke response due"],
    ["an approved I-130's", { caseBasis: "family", familyCategory: "F2A", i130FilingDate: "2025-01-05", i130ApprovalDate: "2026-06-01", rfeEntries: [entry("I-130", "revoke")] }, "I-130 intent to revoke response due"],
    ["an I-485's intent to deny", { i485FilingDate: "2026-06-01", rfeEntries: [entry("I-485", "deny")] }, "I-485 intent to deny response due"],
    ["an approved H-1B's intent to revoke", { caseType: "h1b", h1bFilingDate: "2026-04-01", h1bApprovalDate: "2026-06-01", rfeEntries: [entry("I-129", "revoke")] }, "I-129 intent to revoke response due"],
  ])("%s is the day typed, by its own name, until it's answered", (_name, c, label) => {
    expect(due(c).map((d) => [d.date, d.label])).toEqual([["2027-01-11", label]]);
    const e = c.rfeEntries[0]!;
    expect(due({ ...c, rfeEntries: [{ ...e, responseSubmittedDate: "2026-12-20" }] })).toEqual([]);
    // No due day typed: nothing is worked out in its place.
    expect(due({ ...c, rfeEntries: [{ ...e, responseDueDate: "" }] })).toEqual([]);
  });

  it("keeps its name in the reminder, and a request for evidence keeps its own", () => {
    expect(formatDeadlineType("rfe_due", "I-485", undefined, "deny")).toBe("I-485 intent to deny response due");
    expect(formatDeadlineType("rfe_due", "I-485")).toBe("I-485 RFE response due");
  });

  it("is questioned past the 30 days USCIS may give, and three for mail, and a revocation's never is", () => {
    // Came Dec 10 2026: 33 days is Tuesday, Jan 12 2027.
    const ids = (notice: "deny" | "revoke" | null, day: string) =>
      validateRFE({ form: "I-485", notice, i140_filing_date: null, i485_filing_date: "2026-06-01", rfe_received_date: "2026-12-10", rfe_due_date: day, rfe_submitted_date: null }).warnings.map((w) => w.ruleId);
    expect(ids("deny", "2027-01-12")).not.toContain("V-RFE-06");
    expect(ids("deny", "2027-01-13")).toContain("V-RFE-06");
    expect(ids(null, "2027-01-13")).not.toContain("V-RFE-06");
    expect(ids("revoke", "2027-06-01")).not.toContain("V-RFE-06");
  });
});

describe("the case's stage", () => {
  const approved = { i140FilingDate: "2026-01-05", i140ApprovalDate: "2026-06-01" };
  it("stays where the case had reached while a revocation waits for its answer, and goes back once it's answered", () => {
    const status = (c: object) => calculateAutoStatus(c as never);
    const revoke = entry("I-140", "revoke");
    expect(status({ ...approved, rfeEntries: [revoke] })).toEqual({ caseStatus: "i140", progressStatus: "rfi_rfe" });
    const i485 = { ...approved, greenCardPath: "adjustment", i485FilingDate: "2026-07-01" };
    expect(status({ ...i485, rfeEntries: [revoke] })).toEqual({ caseStatus: status(i485).caseStatus, progressStatus: "rfi_rfe" });
    expect(status({ ...i485, rfeEntries: [{ ...revoke, responseSubmittedDate: "2026-12-20" }] })).toEqual(status(i485));
  });
});

const LABELS = { employerName: "Road", positionTitle: "", beneficiaryIdentifier: "", isProfessionalOccupation: false, rfiEntries: [], additionalRecruitmentMethods: [], calendarSyncEnabled: true };
const calendar = (c: object) => extractCalendarEvents(calendarSyncCase({ _id: "c1", ...LABELS, ...c } as never), getDefaultCalendarPreferences(), TODAY).events.filter((e) => e.eventType === "rfe_due");

describe("who sees a notice", () => {
  it("reminds the owner by its name, and a second person only when the kind of case isn't the owner's own", async () => {
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const email = "owner@example.com";
    await t.run(async (ctx) => {
      await ctx.db.patch(me.userId, { email });
      await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
    });
    const today = easternDay();
    const rfeEntries = [entry("I-485", "deny", { receivedDate: addDaysToISO(today, -20), responseDueDate: addDaysToISO(today, 7) })];
    const id = await me.mutation(api.cases.create, { employerName: "Road", positionTitle: "Engineer" });
    const reminders = async (c: object) => {
      await t.run((ctx) => ctx.db.patch(id, { ...c, rfeEntries } as never));
      return (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.deadlineType === "rfe_due");
    };
    for (const [c, copies] of [[{}, 1], [{ caseBasis: "asylum", i589FilingDate: "2020-01-02" }, 0]] as const) {
      const due = await reminders(c);
      expect(due.map((r) => [r.requestForm, r.requestNotice, r.daysUntilDeadline])).toEqual([["I-485", "deny", 7]]);
      expect(generateNotificationTitle("rfe_alert", due[0]! as never)).toBe("I-485 intent to deny response due in 7 days");
      expect(copiesByCase(due as never).size).toBe(copies);
    }
    await finishScheduledFunctions(t);
  });

  it.each([...PERSONAL_ONLY_BASES])("%s: the person alone, on any form, whether or not the switch is on", (caseBasis) => {
    for (const open of [true, false]) {
      state.open = open;
      for (const form of ["I-485", "I-765"] as const) {
        const c = { ...LABELS, caseBasis, i485FilingDate: "2026-06-01", rfeEntries: [entry(form, "deny")] };
        expect(isOwnFilingRequest(caseBasis, { form, notice: "deny" })).toBe(true);
        expect(calendar(c)).toEqual([]);
        expect(withoutPersonalOnlyDetails(c).rfeEntries).toEqual([]);
        expect(clientCaseView(c as never).rfeEntries).toEqual([]);
        // Nor does the stage, which the assistant and a firm's list read, say one is open.
        expect(calculateAutoStatus(c as never).progressStatus).not.toBe("rfi_rfe");
      }
    }
  });

  it("goes where a request for evidence goes on an employer's or a family petition, by its own name", () => {
    for (const c of [{ i140FilingDate: "2026-06-01", rfeEntries: [entry("I-140", "deny")] }, { caseBasis: "family", i130FilingDate: "2026-06-01", rfeEntries: [entry("I-130", "deny")] }]) {
      expect(calendar(c).map((e) => [e.date, formatEventTitle(e)])).toEqual([["2027-01-11", "Intent to deny response due: Road"]]);
      expect(clientCaseView({ ...LABELS, ...c } as never).rfeEntries).toMatchObject([{ notice: "deny" }]);
      expect(withoutPersonalOnlyDetails(c).rfeEntries).toHaveLength(1);
    }
  });
});

describe("saving one", () => {
  it("is refused while the switch is off, and one the case already holds is kept", async () => {
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const id = await me.mutation(api.cases.create, { employerName: "Road", positionTitle: "Engineer" });
    const save = (rfeEntries: object[]) => me.mutation(api.cases.update, { id, i140FilingDate: "2026-06-01", rfeEntries } as never);
    state.open = false;
    await expect(save([entry("I-140", "deny")])).rejects.toThrow(/can't be kept/);
    await save([entry("I-140")]);
    state.open = true;
    await save([entry("I-140", "deny")]);
    state.open = false;
    await save([entry("I-140", "deny", { responseSubmittedDate: "2026-12-20" })]);
    expect((await t.run((ctx) => ctx.db.get(id)))!.rfeEntries).toMatchObject([{ notice: "deny", responseSubmittedDate: "2026-12-20" }]);
    // A saved request can't become a notice while it's off.
    expect(requestEntryProblems({ rfeEntries: [entry("I-140", "deny")] }, { rfeEntries: [entry("I-140")] }).map((p) => p.ruleId)).toEqual(["V-RFE-08"]);
    await finishScheduledFunctions(t);
  });

  it("leaves a file's notice out whole while the switch is off, never as a request for evidence", () => {
    const file = [entry("I-140", undefined, { id: "r0" }), entry("I-485", "deny")];
    expect(importableRequests(file)).toEqual({ kept: file, leftOut: [] });
    state.open = false;
    expect(importableRequests(file).kept.map((e) => e.id)).toEqual(["r0"]);
    expect(importableRequests(file).leftOut).toHaveLength(1);
  });

  it("takes a notice of intent to revoke on a petition alone", () => {
    const ids = (form: RfeEntryForm) => requestEntryProblems({ rfeEntries: [entry(form, "revoke")] }).map((p) => p.ruleId);
    expect(["I-140", "I-130", "I-129"].flatMap((f) => ids(f as RfeEntryForm))).toEqual([]);
    expect(ids("I-485")).toEqual(["V-RFE-08"]);
  });
});

describe("the one question on the road", () => {
  const filed = { i140FilingDate: "2026-06-01" };
  const approved = { ...filed, i140ApprovalDate: "2026-09-01" };
  it("is asked only when the step can have more than one, and never beside an open one", () => {
    expect(stepSentChoices("I-140", filed)).toEqual(["rfe", "deny"]);
    expect(stepSentChoices("I-140", approved)).toEqual(["revoke"]);
    expect(stepSentChoices("I-140", { ...approved, i140DenialDate: "2026-10-01" })).toEqual([]);
    expect(stepSentChoices("I-485", { i485FilingDate: "2026-06-01", i485ApprovalDate: "2026-09-01" })).toEqual([]);
    expect(stepSentChoices("I-140", { ...filed, rfeEntries: [entry("I-140")] })).toEqual([]);
    state.open = false;
    expect(stepSentChoices("I-140", filed)).toEqual(["rfe"]);
    expect(stepSentChoices("I-140", approved)).toEqual([]);
  });

  it("saves the notice beside the older request, and an edit keeps what it is", () => {
    const draft = { receivedDate: "2026-12-10", responseDueDate: "2027-01-11", responseSubmittedDate: null };
    const older = entry("I-140", undefined, { id: "r0", responseSubmittedDate: "2026-12-01", receivedDate: "2026-11-01" });
    const both = savingStepRfe([older], "I-140", null, draft, { newId: "r1", now: 5 }, "deny");
    expect(both).toEqual([older, { id: "r1", createdAt: 5, receivedDate: "2026-12-10", responseDueDate: "2027-01-11", form: "I-140", notice: "deny" }]);
    expect(savingStepRfe(both, "I-140", "r1", { ...draft, responseSubmittedDate: "2026-12-20" })[1]).toMatchObject({ notice: "deny", responseSubmittedDate: "2026-12-20" });
    expect(stepRfeProblems("I-140", { ...draft, responseDueDate: "" }, "2026-06-01", TODAY, "deny").map((p) => p.message)).toEqual(["Add the due date printed on the notice."]);
  });
});
