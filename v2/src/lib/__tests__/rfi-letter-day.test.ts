/** The day DOL's letter prints is the one every reader uses, and a stored RFI never changes by itself (20 CFR 656.20(d)). */
import { describe, expect, it } from "vitest";
import { getAllDateConstraints } from "@/lib/forms/date-constraints";
import { initializeFormData } from "@/components/forms/case-form.helpers";
import { cascadeFieldChange } from "@/hooks/useFormCalculations";
import { buildCaseUpdate } from "@/lib/ai/caseActions";
import type { UpdateCaseInput } from "@/lib/ai/tools";
import { validateCaseForm, type CaseFormData } from "@/lib/forms/case-form-schema";
import type { Doc } from "@convex/_generated/dataModel";
import { extractActiveDeadlines } from "@convex/lib/perm/deadlines/extractActiveDeadlines";
import { mapToValidatorFormat } from "@convex/lib/perm/utils/fieldMapper";
import { validateCase } from "@convex/lib/perm/validators/validateCase";

const entry = (responseDueDate: string) => ({ id: "rfi_1", receivedDate: "2026-03-06", responseDueDate, createdAt: 1 });
const FILED = { eta9089FilingDate: "2025-12-01", caseStatus: "eta9089", progressStatus: "rfi_rfe" };

describe("an RFI's due day", () => {
  it("is the letter's day on the deadline list that reminders, Next up and the calendar read", () => {
    const deadlines = extractActiveDeadlines({ ...FILED, rfiEntries: [entry("2026-04-01")] } as Parameters<typeof extractActiveDeadlines>[0], "2026-03-10");
    expect(deadlines.filter((d) => d.type.startsWith("rfi")).map((d) => d.date)).toEqual(["2026-04-01"]);
  });

  it.each(["2026-04-05", "2026-04-01", "2026-04-20"])("stored as %s, it opens, saves and takes another change as it was", (due) => {
    const stored = { ...FILED, employerName: "Test Corp", beneficiaryIdentifier: "JD", positionTitle: "Engineer", rfiEntries: [entry(due)] };
    const form = initializeFormData("edit", stored);
    expect(form.rfiEntries).toEqual([entry(due)]);
    // Neither the form's check nor the server's refuses it, or rewrites it.
    expect(validateCaseForm(form).errors.filter((e) => e.field.startsWith("rfi"))).toEqual([]);
    const server = validateCase(mapToValidatorFormat(stored as Parameters<typeof mapToValidatorFormat>[0]), { today: "2026-03-10" });
    expect(server.errors.filter((e) => e.field.startsWith("rfi"))).toEqual([]);
    // Another date changed on the case, by the form or the page.
    const typed = { ...form, eta9089FilingDate: "2025-12-02" } as CaseFormData;
    expect(cascadeFieldChange(form, typed, "eta9089FilingDate").updates).not.toHaveProperty("rfiEntries");
    expect(getAllDateConstraints(typed)).not.toHaveProperty("rfiEntries");
    // Its answer recorded by the assistant leaves the due day alone.
    const answered = buildCaseUpdate({ caseId: "c", rfiResponseSubmittedDate: "2026-03-20" } as unknown as UpdateCaseInput, stored as unknown as Doc<"cases">);
    if ("kind" in answered) throw new Error("expected a change");
    expect((answered.args.rfiEntries as { responseDueDate: string }[])[0]!.responseDueDate).toBe(due);
  });
});
