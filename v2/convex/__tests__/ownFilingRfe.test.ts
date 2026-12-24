/**
 * A request for evidence on a filing of the person's own (an N-400, an I-751, a TPS I-821, a DACA I-821D, an O-1's
 * I-129, a K-1's I-129F, an asylee's I-730): due the day its notice prints and never a day we work out, judged against
 * its own form's filing, reminded to the person alone.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { stepRfeOffered, type StepRfeForm } from "../../src/lib/myCase/stepRfe";
import { myCaseRoad } from "../../src/lib/myCase/road";
import { api } from "../_generated/api";
import { extractCalendarEvents, getDefaultCalendarPreferences } from "../lib/calendarEventExtractor";
import { calendarSyncCase } from "../lib/caseDates";
import { clientCaseView } from "../lib/clientCaseLinks";
import { buildUserNotificationPrefs } from "../lib/notificationHelpers";
import { o1RfeWaiting } from "../lib/o1Road";
import { casePremium } from "../lib/perm/calculators/casePremium";
import { extractActiveDeadlines } from "../lib/perm/deadlines";
import { buildDeadlineInput } from "../lib/perm/deadlines/buildDeadlineInput";
import { NO_GREEN_CARD_BASES, withoutPersonalOnlyDetails } from "../lib/perm/greenCard";
import { isOwnFilingRequest, rfeFormsFor, rfeFormFiledOn, type RfeEntryForm } from "../lib/perm/rfeForms";
import { validateRFE } from "../lib/perm/validators/rfe";
import { copiesByCase } from "../lib/reminderRecipients";
import { buildDefaultProfile } from "../lib/userDefaults";

const state = vi.hoisted(() => ({ open: true }));
vi.mock("../lib/ownFilingRfe", () => ({
  get OWN_FILING_RFE_OPEN() {
    return state.open;
  },
}));
setupSchedulerTests();
beforeEach(() => {
  state.open = true;
});

const TODAY = "2026-12-24";
const OWN = [
  ["n400", "N-400", "n400FilingDate"],
  ["i751", "I-751", "i751FilingDate"],
  ["tps", "I-821", "i821FilingDate"],
  ["daca", "I-821D", "i821dFilingDate"],
  ["o1", "I-129", "o1FilingDate"],
  ["k1", "I-129F", "k1FilingDate"],
  ["asylum", "I-730", "i730FilingDate"],
] as const satisfies readonly (readonly [string, RfeEntryForm, string])[];
const rfe = (form: RfeEntryForm, more = {}) => ({ id: "r1", form, receivedDate: "2026-12-01", responseDueDate: "2027-02-23", createdAt: 1, ...more });

describe("a request for evidence on the person's own filing", () => {
  it.each(OWN)("is a %s case's deadline on its %s, on the day typed, until it's answered", (caseBasis, form, filed) => {
    const due = (more = {}) =>
      extractActiveDeadlines(buildDeadlineInput({ caseBasis, [filed]: "2026-10-01", rfeEntries: [rfe(form, more)] } as never), TODAY).filter((d) => d.type === "rfe_due");
    expect(due().map((d) => [d.date, d.requestForm])).toEqual([["2027-02-23", form]]);
    expect(due({ responseSubmittedDate: "2026-12-20" })).toEqual([]);
    // No due day typed: nothing is worked out in its place.
    expect(due({ responseDueDate: "" })).toEqual([]);
  });

  it.each(OWN)("%s: a request on its %s can't come before that filing", (_basis, form, filed) => {
    const on = rfeFormFiledOn(form, { [filed]: "2026-12-05" });
    expect(on).toBe("2026-12-05");
    const field = `${form.toLowerCase().replace("-", "")}_filing_date`;
    const input = { form, i140_filing_date: null, rfe_received_date: "2026-12-01", rfe_due_date: "2027-02-23", rfe_submitted_date: null, [field]: on };
    expect(validateRFE(input).errors.map((e) => e.ruleId)).toEqual(["V-RFE-01"]);
  });

  it("is on no other kind of case, and every road but the two work permit ones has its own filing", () => {
    for (const c of [{}, { caseBasis: "family" }, { caseType: "h1b" }]) expect(rfeFormsFor(c)).not.toContain("N-400");
    expect(NO_GREEN_CARD_BASES.filter((b) => rfeFormsFor({ caseBasis: b })[0] === "I-140")).toEqual(["opt", "h4"]);
  });

  it("is never emailed to a second person, whose email would say what kind of case it is", () => {
    const one = { caseId: "c1", deadlineType: "rfe_due", requestForm: "I-821D", deadlineDate: "2027-02-23", daysUntilDeadline: 7, userPrefs: buildUserNotificationPrefs(buildDefaultProfile("u1" as never) as never) };
    expect(copiesByCase([{ ...one, ownFiling: true }]).size).toBe(0);
    expect(copiesByCase([{ ...one, requestForm: "I-485" }]).size).toBe(1);
  });

  it("stops an O-1's premium clock until the answer, as the two older days did", () => {
    const o1 = { caseBasis: "o1", o1Premium: "yes", o1FilingDate: "2026-11-23" };
    expect(casePremium({ ...o1, rfeEntries: [rfe("I-129")] }, TODAY)?.clock.phase).toBe("stopped");
    expect(casePremium({ ...o1, rfeEntries: [rfe("I-129", { responseSubmittedDate: "2026-12-14" })] }, TODAY)).toMatchObject({ from: "answer" });
    expect(o1RfeWaiting({ ...o1, rfeEntries: [rfe("I-129")] })).toBe("2026-12-01");
    expect(o1RfeWaiting({ ...o1, rfeEntries: [rfe("I-129", { responseSubmittedDate: "2026-12-14" })] })).toBeNull();
  });
});

const LABELS = { employerName: "Road", positionTitle: "", beneficiaryIdentifier: "", isProfessionalOccupation: false, additionalRecruitmentMethods: [], calendarSyncEnabled: true };
const calendarDays = (c: object) =>
  extractCalendarEvents(calendarSyncCase({ _id: "c1", ...LABELS, ...c } as never), getDefaultCalendarPreferences(), TODAY)
    .events.filter((e) => e.eventType === "rfe_due")
    .map((e) => e.date);

describe("where such a request goes", () => {
  it.each(OWN)("%s: never to a connected calendar when it's on the %s, though a work permit's still does", (caseBasis, form) => {
    const own = rfe(form);
    expect(calendarDays({ caseBasis, rfeEntries: [own] })).toEqual([]);
    // The later of the two: the one that stays behind doesn't take its place.
    expect(calendarDays({ caseBasis, rfeEntries: [own, rfe("I-765", { id: "r2", responseDueDate: "2027-03-01" })] })).toEqual(["2027-03-01"]);
    expect(calendarDays({ caseBasis, rfeEntries: [own, rfe("I-485", { id: "r2", responseDueDate: "2027-03-01" })] })).toEqual(["2027-03-01"]);
  });

  it("an H-1B's I-129 request is no filing of the person's own, and still reaches the calendar", () => {
    expect(calendarDays({ caseType: "h1b", rfeEntries: [rfe("I-129")] })).toEqual(["2027-02-23"]);
    expect(isOwnFilingRequest("family", { form: "I-129F" })).toBe(false);
  });

  it.each(OWN)("%s: never into what the assistant or a firm's client reads", (caseBasis, form) => {
    const c = { caseBasis, rfeEntries: [rfe(form), rfe("I-765", { id: "r2" })], rfiEntries: [], additionalRecruitmentMethods: [] };
    for (const read of [withoutPersonalOnlyDetails(c), clientCaseView(c as never)]) {
      expect((read.rfeEntries as { id: string }[]).map((e) => e.id)).toEqual(["r2"]);
    }
  });

  it("isn't counted by the assistant's filters, or read by name", async () => {
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const id = await me.mutation(api.cases.create, { employerName: "Road", positionTitle: "" });
    const hold = (...rfeEntries: object[]) => t.run((ctx) => ctx.db.patch(id, { caseBasis: "n400", n400FilingDate: "2020-01-02", rfeEntries } as never));
    const found = async (args: object) => (await me.query(api.chatCaseData.queryCases, args as never)).count;
    const late = { receivedDate: "2020-02-01", responseDueDate: "2020-04-01" };
    const never = [{ hasRfe: true }, { hasOverdueDeadline: true }];

    await hold(rfe("N-400", late));
    for (const args of never) expect(await found(args), JSON.stringify(args)).toBe(0);
    const { cases } = await me.query(api.chatCaseData.queryCases, { fields: ["rfeEntries"] } as never);
    expect((cases as { rfeEntries: unknown }[])[0]!.rfeEntries).toEqual([]);

    // The same request on the work permit is counted as it always was.
    await hold(rfe("N-400", late), rfe("I-765", { id: "r2", ...late }));
    for (const args of never) expect(await found(args), JSON.stringify(args)).toBe(1);
    await finishScheduledFunctions(t);
  });
});

describe("while the switch is off", () => {
  const O1 = { caseBasis: "o1", o1FilingDate: "2026-10-01" };
  const o1Days = () => myCaseRoad(O1 as never).steps.find((s) => s.key === "o1Decision")!.dates.map((d) => d.field as string);

  it("offers none on such a filing, keeps the O-1's two days, and still takes a K-1's", () => {
    expect(o1Days()).not.toContain("o1RfeIssuedDate");
    state.open = false;
    expect(OWN.map(([, form]) => form).filter((f) => stepRfeOffered(f as StepRfeForm))).toEqual(["I-129F"]);
    for (const form of ["I-140", "I-130", "I-485", "I-765", "I-131"] as const) expect(stepRfeOffered(form)).toBe(true);
    expect(o1Days()).toEqual(expect.arrayContaining(["o1RfeIssuedDate", "o1RfeResponseDate"]));
  });

  it("leaves a K-1's request as it was: no deadline, and its dates where they were read", () => {
    state.open = false;
    const c = { caseBasis: "k1", k1FilingDate: "2026-10-01", rfeEntries: [rfe("I-129F")] };
    expect(extractActiveDeadlines(buildDeadlineInput(c as never), TODAY).filter((d) => d.type === "rfe_due")).toEqual([]);
    expect(withoutPersonalOnlyDetails(c).rfeEntries).toEqual([{ id: "r1", receivedDate: "2026-12-01", responseDueDate: "2027-02-23", createdAt: 1 }]);
    expect(calendarDays(c)).toEqual([]);
  });
});
