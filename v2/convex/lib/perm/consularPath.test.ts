/**
 * The consular path on a saved case (convex/lib/perm/greenCard.ts): the National Visa Center's steps, the interview
 * and what follows it, each a date the person types (never read from CEAC or any State Department page). The order the
 * checks hold is State's own, from its Immigrant Visa Process pages (steps 3, 9 and 12, saved Dec 4 2026).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CONSULAR_DATE_FIELDS,
  CONSULAR_DETAILS_OPEN,
  CONSULAR_DETAIL_FIELDS,
  GREEN_CARD_FIELD_LABELS,
  GREEN_CARD_TEXT_FIELDS,
  consularDetailsRefused,
  greenCardPathOf,
} from "./greenCard";
import { calculateAutoStatus, type StatusCalculationInput } from "./statusCalculation";
import { validateGreenCard } from "./validators/greenCard";
import { validateCase } from "./validators/validateCase";
import { mapToValidatorFormat } from "./utils/fieldMapper";
import { LATER_DATE_FIELDS } from "../countedCaseDates";

const ruleIds = (r: { errors: readonly { ruleId: string }[] }) => r.errors.map((e) => e.ruleId);

describe("the consular fields", () => {
  it("are the National Visa Center's steps, the interview and what follows it, in State's order", () => {
    expect(CONSULAR_DATE_FIELDS).toEqual([
      "nvcSentDate",
      "nvcReceivedDate",
      "nvcWelcomeLetterDate",
      "nvcFeesPaidDate",
      "ds260SubmittedDate",
      "nvcDocumentarilyCompleteDate",
      "consularInterviewLetterDate",
      "consularInterviewDate",
      "consularAdminProcessingDate",
      "visaIssuedDate",
      "usEntryDate",
    ]);
  });

  it("each has a label, and the post is a text field like the receipts", () => {
    for (const f of [...CONSULAR_DATE_FIELDS, "consularPost"] as const) {
      expect(GREEN_CARD_FIELD_LABELS[f], f).toMatch(/\S/);
    }
    expect(GREEN_CARD_TEXT_FIELDS).toContain("consularPost");
    expect(GREEN_CARD_FIELD_LABELS.nvcDocumentarilyCompleteDate).toBe("Documentarily complete (DQ)");
  });

  it("start the consular path from any of their dates", () => {
    expect(greenCardPathOf({ nvcWelcomeLetterDate: "2026-01-02" })).toBe("consular");
    expect(greenCardPathOf({ nvcDocumentarilyCompleteDate: "2026-01-02" })).toBe("consular");
  });
});

describe("the post, the visa and the entry: off until the Privacy Policy names them", () => {
  it("are the three details the switch holds", () => {
    expect(CONSULAR_DETAIL_FIELDS).toEqual(["consularPost", "visaIssuedDate", "usEntryDate"]);
  });

  it("are refused while the switch is off, and a clear or an absent field never is", () => {
    expect(consularDetailsRefused({ visaIssuedDate: "2026-05-01" }, false)).toMatch(/visa was issued/);
    expect(consularDetailsRefused({ consularPost: "mumbai" }, false)).toMatch(/consulate/);
    expect(consularDetailsRefused({ usEntryDate: "2026-06-01" }, false)).toMatch(/entered the US/);
    expect(consularDetailsRefused({ visaIssuedDate: null, consularPost: undefined, usEntryDate: "" }, false)).toBeNull();
    const covered: Parameters<typeof consularDetailsRefused>[0] & { nvcDocumentarilyCompleteDate: string } = {
      nvcDocumentarilyCompleteDate: "2026-01-02",
    };
    expect(consularDetailsRefused(covered, false)).toBeNull();
  });

  it("are taken now the switch is on (the Privacy Policy names them since Dec 7 2026)", () => {
    expect(CONSULAR_DETAILS_OPEN).toBe(true);
    expect(consularDetailsRefused({ visaIssuedDate: "2026-05-01", consularPost: "mumbai" })).toBeNull();
    expect(consularDetailsRefused({ visaIssuedDate: "2026-05-01", consularPost: "mumbai" }, true)).toBeNull();
  });
});

describe("the public figures", () => {
  it("count none of the new consular dates: the policy's counted list names only the consulate's interview", () => {
    const counted: readonly string[] = LATER_DATE_FIELDS;
    const added = CONSULAR_DATE_FIELDS.filter((f) => !["nvcReceivedDate", "ds260SubmittedDate", "consularInterviewDate"].includes(f));
    expect(added.filter((f) => counted.includes(f))).toEqual([]);
    expect(counted).not.toContain("consularPost");
  });
});

describe("the consular stage's progress", () => {
  const approvedI140: StatusCalculationInput = {
    pwdFilingDate: "2023-01-10",
    pwdDeterminationDate: "2023-04-10",
    eta9089FilingDate: "2023-08-01",
    eta9089CertificationDate: "2024-05-01",
    i140FilingDate: "2024-06-01",
    i140ApprovalDate: "2024-09-01",
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const at = (extra: Partial<StatusCalculationInput>) => calculateAutoStatus({ ...approvedI140, ...extra });

  it("is working through the welcome letter and the fees", () => {
    expect(at({ nvcWelcomeLetterDate: "2025-01-02" })).toEqual({ caseStatus: "consular", progressStatus: "working" });
    expect(at({ nvcFeesPaidDate: "2025-01-09" })).toEqual({ caseStatus: "consular", progressStatus: "working" });
  });

  it("is filed once documentarily complete or an interview letter came, waiting on NVC and the consulate", () => {
    expect(at({ nvcDocumentarilyCompleteDate: "2025-03-02" })).toEqual({ caseStatus: "consular", progressStatus: "filed" });
    expect(at({ consularInterviewLetterDate: "2025-04-02" })).toEqual({ caseStatus: "consular", progressStatus: "filed" });
  });

  it("is under review after the interview, and through 221(g) administrative processing", () => {
    expect(at({ consularInterviewDate: "2025-05-02", consularAdminProcessingDate: "2025-05-02" })).toEqual({
      caseStatus: "consular",
      progressStatus: "under_review",
    });
  });

  it("is approved once the visa was issued", () => {
    expect(at({ consularInterviewDate: "2025-05-02", visaIssuedDate: "2025-05-09" })).toEqual({
      caseStatus: "consular",
      progressStatus: "approved",
    });
  });
});

describe("validateGreenCard: the consular steps in State's order", () => {
  it("passes each step on the same day as the one before it", () => {
    const sameDay = "2025-03-01";
    expect(
      validateGreenCard({
        nvc_sent_date: sameDay,
        nvc_received_date: sameDay,
        nvc_welcome_letter_date: sameDay,
        nvc_fees_paid_date: sameDay,
        ds260_submitted_date: sameDay,
        nvc_documentarily_complete_date: sameDay,
        consular_interview_letter_date: sameDay,
        consular_interview_date: sameDay,
        consular_admin_processing_date: sameDay,
        visa_issued_date: sameDay,
        us_entry_date: sameDay,
      }).valid,
    ).toBe(true);
  });

  it.each([
    ["V-GC-28", { nvc_sent_date: "2025-03-01", nvc_received_date: "2025-02-01" }],
    ["V-GC-32", { i140_approval_date: "2025-03-01", nvc_sent_date: "2025-02-01" }],
    ["V-GC-09", { nvc_received_date: "2025-03-01", nvc_welcome_letter_date: "2025-02-01" }],
    ["V-GC-10", { nvc_welcome_letter_date: "2025-03-01", nvc_fees_paid_date: "2025-02-01" }],
    ["V-GC-11", { nvc_fees_paid_date: "2025-03-01", ds260_submitted_date: "2025-02-01" }],
    ["V-GC-12", { ds260_submitted_date: "2025-03-01", nvc_documentarily_complete_date: "2025-02-01" }],
    ["V-GC-12", { nvc_fees_paid_date: "2025-03-01", nvc_documentarily_complete_date: "2025-02-01" }],
    ["V-GC-13", { nvc_documentarily_complete_date: "2025-03-01", consular_interview_letter_date: "2025-02-01" }],
    ["V-GC-14", { consular_interview_letter_date: "2025-03-01", consular_interview_date: "2025-02-01" }],
    ["V-GC-14", { nvc_documentarily_complete_date: "2025-03-01", consular_interview_date: "2025-02-01" }],
    ["V-GC-15", { consular_interview_date: "2025-03-01", consular_admin_processing_date: "2025-02-01" }],
    ["V-GC-16", { consular_interview_date: "2025-03-01", visa_issued_date: "2025-02-01" }],
    ["V-GC-16", { consular_admin_processing_date: "2025-03-01", visa_issued_date: "2025-02-01" }],
    ["V-GC-17", { visa_issued_date: "2025-03-01", us_entry_date: "2025-02-01" }],
    ["V-GC-18", { consular_post: "Mumbai, India!" }],
  ])("%s refuses a step dated before the one State puts first, or a post that isn't one", (rule, input) => {
    expect(ruleIds(validateGreenCard(input))).toEqual([rule]);
  });

  it("reaches the case's own field names through the case validator", () => {
    const result = validateCase(
      mapToValidatorFormat({
        caseStatus: "consular",
        progressStatus: "filed",
        nvcFeesPaidDate: "2025-03-01",
        ds260SubmittedDate: "2025-02-01",
      }),
    );
    expect(result.errors.map((e) => [e.ruleId, e.field])).toContainEqual(["V-GC-11", "ds260_submitted_date"]);
  });
});
