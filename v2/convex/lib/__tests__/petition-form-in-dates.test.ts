import { describe, expect, it } from "vitest";

import { caseToCalendarEvents } from "../../../src/lib/calendar/event-mapper";
import { extractRfeDeadlines } from "../../../src/lib/timeline/milestones";
import { receiptsOfCase } from "../caseReceipts";
import { transformCaseUpdate } from "../digestHelpers";
import { formatCaseStatus } from "../notificationHelpers";
import { extractActiveDeadlines } from "../perm/deadlines";
import { petitionFormOf, type EbCategory } from "../perm/greenCard";
import { buildDeadlineInput, validateCase, mapToValidatorFormat } from "../perm";
import { requestEntryProblems } from "../perm/validators/requestEntries";

/** An EB-4's petition is the I-360 and an EB-5's the I-526: dates, alerts and refusals never call either an I-140. */
const FORMS = [["EB-4", "I-360"], ["EB-5", "I-526"], ["EB-2", "I-140"]] as const satisfies readonly (readonly [EbCategory, string])[];
const rfe = (id: string) => ({ id, form: "I-140", receivedDate: "2098-10-01", responseDueDate: "2098-12-01", createdAt: 0 });

describe.each(FORMS)("a petition on an %s case is the %s", (ebCategory, form) => {
  it("in a stage notice and the weekly email", () => {
    expect(formatCaseStatus("i140", petitionFormOf({ ebCategory }))).toBe(form);
    const raw = { caseId: "c" as never, employerName: "", beneficiaryIdentifier: "", caseStatus: "i140", progressStatus: "filed", updatedAt: 0, petitionForm: petitionFormOf({ ebCategory }) };
    expect(transformCaseUpdate(raw).changeDescription).toBe(`${form} stage: Filed`);
  });

  it("on the calendar and the timeline", () => {
    const events = caseToCalendarEvents({ _id: "c", employerName: "", beneficiaryIdentifier: "", caseStatus: "i140", progressStatus: "filed", ebCategory, i140FilingDate: "2098-09-01", rfeEntries: [rfe("r")] } as never);
    expect(events.map((e) => e.title)).toEqual([`${form} filed`, `${form} RFE due`]);
    expect(extractRfeDeadlines([rfe("r")] as never, petitionFormOf({ ebCategory }))[0]!.label).toBe(`${form} RFE due`);
  });

  it("in what a save is refused for", () => {
    const c = { ebCategory, caseBasis: "employment", i140FilingDate: "2026-05-01", i140ApprovalDate: "2026-04-01", i140DenialDate: "2026-06-01", rfeEntries: [{ ...rfe("a"), receivedDate: "2026-04-15", responseDueDate: "2026-06-15" }] };
    const said = validateCase(mapToValidatorFormat(c as never)).errors.map((e) => e.message).join("\n");
    expect(said).toContain(`${form} approval date must be after filing date`);
    expect(said).toContain(`An ${form} has one decision`);
    expect(said).toContain(`after ${form} filing date`);
    if (form !== "I-140") expect(said).not.toContain("I-140");
    expect(requestEntryProblems({ ebCategory, rfeEntries: [rfe("a"), rfe("b")] })[0]!.message).toContain(`Only one RFE on the ${form} `);
  });

  it("in the list of a case's receipts", () => {
    expect(receiptsOfCase({ ebCategory, i140ReceiptNumber: "IOE0000000012" })[0]!.form).toBe(form);
  });
});

describe("the words that stay the I-140's", () => {
  it("the last day to file after a certification never comes on an EB-4 or EB-5 case, which rests on none", () => {
    const due = (ebCategory: EbCategory) =>
      extractActiveDeadlines(buildDeadlineInput({ _id: "c", caseStatus: "i140", ebCategory, eta9089CertificationDate: "2098-10-01", eta9089ExpirationDate: "2099-03-29" } as never), "2098-12-01").map((d) => d.type);
    expect(due("EB-2")).toContain("i140_filing_deadline");
    expect(due("EB-4")).not.toContain("i140_filing_deadline");
    expect(due("EB-5")).not.toContain("i140_filing_deadline");
  });
});

it("names every stage in the weekly email, never its key", () => {
  const said = (caseStatus: string) => transformCaseUpdate({ caseId: "c" as never, employerName: "", beneficiaryIdentifier: "", caseStatus, updatedAt: 0 }).changeDescription;
  expect(["i130", "i485", "consular", "complete"].map(said)).toEqual(["I-130 stage", "I-485 stage", "Consular processing stage", "Complete"]);
});
