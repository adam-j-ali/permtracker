/**
 * A request for evidence on a filing of the person's own (an N-400, an I-751, a TPS I-821, a DACA I-821D, an O-1's
 * I-129, a K-1's I-129F, an asylee's I-730): due the day its notice prints and never a day we work out, judged against
 * its own form's filing, reminded to the person alone.
 */
import { describe, expect, it } from "vitest";
import { extractActiveDeadlines } from "../lib/perm/deadlines";
import { buildDeadlineInput } from "../lib/perm/deadlines/buildDeadlineInput";
import { rfeFormsFor, rfeFormFiledOn, type RfeEntryForm } from "../lib/perm/rfeForms";
import { validateRFE } from "../lib/perm/validators/rfe";
import { NO_GREEN_CARD_BASES } from "../lib/perm/greenCard";
import { copiesByCase } from "../lib/reminderRecipients";
import { o1RfeWaiting } from "../lib/o1Road";
import { casePremium } from "../lib/perm/calculators/casePremium";
import { buildUserNotificationPrefs } from "../lib/notificationHelpers";
import { buildDefaultProfile } from "../lib/userDefaults";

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
    expect(copiesByCase([{ ...one, personalKind: true }]).size).toBe(0);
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
