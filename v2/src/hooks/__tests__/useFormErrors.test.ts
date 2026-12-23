/** After a refused Save, fixing one field drops every error the change settled, and never adds one while typing. */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { errorsToFieldMap, initializeFormData } from "@/components/forms/case-form.helpers";
import { validateCaseForm, type CaseFormData } from "@/lib/forms/case-form-schema";
import { useFormErrors } from "../useFormErrors";

const NONE = {};
const base = (over: Record<string, unknown>) =>
  ({ ...initializeFormData("add"), employerName: "Test Corp", beneficiaryIdentifier: "JD", positionTitle: "Engineer", ...over }) as CaseFormData;

function saved(values: CaseFormData) {
  const hook = renderHook(({ v }: { v: CaseFormData }) => useFormErrors(NONE, NONE, v), { initialProps: { v: values } });
  act(() => hook.result.current.setLegacyErrors(errorsToFieldMap(validateCaseForm(values).errors)));
  return hook;
}

describe("the errors of a refused Save", () => {
  it("fixing the filing day drops the approval's error too", () => {
    const wrong = base({ i485FilingDate: "2026-06-01", i485ApprovalDate: "2026-03-01" });
    const hook = saved(wrong);
    expect(Object.keys(hook.result.current.mergedErrors)).toContain("i485ApprovalDate");
    hook.rerender({ v: { ...wrong, i485FilingDate: "2025-06-01" } as CaseFormData });
    expect(hook.result.current.mergedErrors).not.toHaveProperty("i485ApprovalDate");
  });

  it("keeps an error that still holds, and adds none the change makes", () => {
    const wrong = base({ pwdFilingDate: "2025-03-01", pwdDeterminationDate: "2025-01-01", i485FilingDate: "2025-06-01" });
    const hook = saved(wrong);
    expect(Object.keys(hook.result.current.mergedErrors)).toEqual(["pwdFilingDate"]);
    hook.rerender({ v: { ...wrong, i485ApprovalDate: "2025-01-01" } as CaseFormData });
    expect(Object.keys(hook.result.current.mergedErrors)).toEqual(["pwdFilingDate"]);
  });

  it("a request's error stays while its title is typed, and goes when its day is fixed", () => {
    const entry = { id: "a", receivedDate: "2025-01-01", responseDueDate: "2025-03-01", createdAt: 1 };
    const wrong = base({ i140FilingDate: "2025-02-01", rfeEntries: [entry] });
    const hook = saved(wrong);
    expect(hook.result.current.mergedErrors).toHaveProperty(["rfeEntries.0.receivedDate"]);
    hook.rerender({ v: { ...wrong, rfeEntries: [{ ...entry, title: "Pay" }] } as CaseFormData });
    expect(hook.result.current.mergedErrors).toHaveProperty(["rfeEntries.0.receivedDate"]);
    hook.rerender({ v: { ...wrong, rfeEntries: [{ ...entry, receivedDate: "2025-02-10" }] } as CaseFormData });
    expect(hook.result.current.mergedErrors).not.toHaveProperty(["rfeEntries.0.receivedDate"]);
  });

  it("an error only the server can judge stays until its own field changes", () => {
    const values = base({ i130FilingDate: "2025-02-01" });
    const hook = renderHook(({ v }: { v: CaseFormData }) => useFormErrors(NONE, NONE, v), { initialProps: { v: values } });
    act(() => hook.result.current.setLegacyErrors({ i130InterviewDate: "This can't come before the I-130 was filed", rfiDueDate: "Late" }, "server"));
    hook.rerender({ v: { ...values, positionTitle: "Manager" } as CaseFormData });
    expect(Object.keys(hook.result.current.mergedErrors)).toEqual(["i130InterviewDate", "rfiDueDate"]);
    hook.rerender({ v: { ...values, positionTitle: "Manager", i130InterviewDate: "2025-03-01", rfiEntries: [{ id: "a", receivedDate: "2025-01-01", responseDueDate: "2025-01-31", createdAt: 1 }] } as CaseFormData });
    expect(hook.result.current.mergedErrors).toEqual({});
  });
});
