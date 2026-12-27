import { describe, expect, it } from "vitest";

import type { Doc } from "../_generated/dataModel";
import { CASE_COLUMNS, samplesOf } from "../../test-utils/sampleCase";
import { WAITING_CASE_FIELDS, WAITING_REQUEST_FIELDS, waitingCaseRow, waitsOnDecision } from "./waitingCase";

/** What the row sends beside the named fields: its id, its two answers, and what's cut down. */
const BESIDE = ["_id", "atDol", "steps", "rfeEntries", "receiptChecks"];

const every = {
  _id: "c1",
  _creationTime: 1,
  ...samplesOf(CASE_COLUMNS, ["receiptChecks"]),
  mainPriorityDate: "2025-02-03",
  receiptChecks: { i140ReceiptNumber: { receipt: "LIN3512345678", checkedAt: 1, form: "I-526E", status: "Case Was Received" } },
  columnAddedLater: "kept columnAddedLater",
} as unknown as Doc<"cases">;

describe("a waiting case's row on the dashboard", () => {
  it("answers a case holding every field with the named ones alone, so a new column stays out until it's named", () => {
    const row = waitingCaseRow(every, [every]);
    expect(Object.keys(row).sort()).toEqual([...BESIDE, ...WAITING_CASE_FIELDS].sort());
    const named = new Set<string>(WAITING_CASE_FIELDS);
    const text = JSON.stringify(row);
    for (const f of Object.keys(every)) if (!named.has(f)) expect(text, f).not.toContain(`kept ${f}"`);
  });

  it("sends a request's form and days without its words, and of USCIS's record the petition's form alone", () => {
    const row = waitingCaseRow(every, [every]);
    expect(Object.keys(row.rfeEntries![0]!).sort()).toEqual([...WAITING_REQUEST_FIELDS].sort());
    expect(row.receiptChecks).toEqual({ i140ReceiptNumber: { form: "I-526E" } });
    expect(row.steps.map((s) => Object.keys(s).sort())).toEqual(row.steps.map(() => ["id", "name", "state"]));
  });

  it("waits on DOL until DOL decides or a USCIS step begins, and on USCIS until it decides", () => {
    const c = (more: object) => ({ caseStatus: "eta9089", ...more }) as unknown as Doc<"cases">;
    const filed = { eta9089FilingDate: "2026-01-15" };
    const read = (more: object) => [waitsOnDecision(c(more)), waitingCaseRow(c(more), []).atDol];
    expect(read(filed)).toEqual([true, true]);
    expect(read({ ...filed, eta9089CertificationDate: "2026-10-01" })).toEqual([false, false]);
    expect(read({ ...filed, i140ReceiptNumber: "LIN3512345678" })).toEqual([false, false]);
    expect(read({ ...filed, i140FilingDate: "2026-10-05" })).toEqual([true, false]);
    expect(read({ i140FilingDate: "2026-10-05", i140ApprovalDate: "2026-10-20" })).toEqual([false, false]);
  });
});
