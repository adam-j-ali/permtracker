import { describe, expect, it } from "vitest";

import { calculateI140FilingDeadline } from "@/lib/perm";
import { parseCaseImportFile, type ImportResult } from "@/lib/import";
import { IMPORT_DATE_FIELDS } from "@/lib/import/caseImport";
import { toImportCaseArgs } from "@/lib/import/importArgs";
import { PERSONAL_ONLY_DATE_FIELDS } from "@convex/lib/perm/greenCard";
import { editableRow, otherDates, rowDateFields, saveRowEdit } from "@/lib/import/rowEdit";

const read = (cases: unknown[]): Promise<ImportResult> => parseCaseImportFile(new File([JSON.stringify(cases)], "cases.json", { type: "application/json" }));
const base = { employerName: "Acme Foods", beneficiaryIdentifier: "A. B." };
const at = (r: ImportResult, i = 0) => r.valid[i] as Record<string, unknown>;

describe("a row edited on the import screen", () => {
  it("moves a filled expiration with the certification date it was counted from", async () => {
    const r = await read([{ ...base, eta9089CertificationDate: "2099-01-10" }]);
    const row = { ...editableRow(at(r)), eta9089CertificationDate: "2099-02-10" };
    const after = saveRowEdit(r, 0, row);
    expect(at(after).eta9089ExpirationDate).toBe(calculateI140FilingDeadline("2099-02-10"));
    expect(after.filledExpirations).toHaveLength(1);
    expect(after.filledExpirations[0]!.certificationDate).toBe("2099-02-10");
  });

  it("keeps an expiration the person typed, and drops the filled one with its certification", async () => {
    const r = await read([{ ...base, eta9089CertificationDate: "2099-01-10" }]);
    const typed = saveRowEdit(r, 0, { ...editableRow(at(r)), eta9089ExpirationDate: "2099-07-01" });
    expect(at(typed).eta9089ExpirationDate).toBe("2099-07-01");
    expect(typed.filledExpirations).toEqual([]);
    const cleared = saveRowEdit(r, 0, { ...editableRow(at(r)), eta9089CertificationDate: "" });
    expect(at(cleared).eta9089CertificationDate).toBeUndefined();
    expect(at(cleared).eta9089ExpirationDate).toBeUndefined();
    expect(cleared.filledExpirations).toEqual([]);
  });

  it("takes back the warning that a case will close once its I-140 filing date is added", async () => {
    const r = await read([{ ...base, eta9089CertificationDate: "2024-01-10" }]);
    expect(r.filledExpirations[0]!.alreadyPassed).toBe(true);
    const after = saveRowEdit(r, 0, { ...editableRow(at(r)), i140FilingDate: "2024-03-01" });
    expect(after.filledExpirations[0]!.alreadyPassed).toBe(false);
  });

  it("saves the edited date when the file kept its dates in a nested object", () => {
    const row = editableRow({ ...base, dates: { pwdFiled: "2026-01-05", etaExpires: "2026-09-01" } });
    expect(row.pwdFilingDate).toBe("2026-01-05");
    expect(toImportCaseArgs({ ...row, pwdFilingDate: "2026-01-06" }).pwdFilingDate).toBe("2026-01-06");
  });

  it("offers every date a row holds, and counts the personal roads' own it leaves as they are", () => {
    const all = Object.fromEntries(IMPORT_DATE_FIELDS.map((f) => [f, "2026-01-05"]));
    const offered = new Set(rowDateFields(all).map((f) => f.field));
    const left = [...new Set(IMPORT_DATE_FIELDS)].filter((f) => !offered.has(f));
    expect(left.every((f) => (PERSONAL_ONLY_DATE_FIELDS as readonly string[]).includes(f))).toBe(true);
    expect(otherDates(all)).toBe(left.length);
    expect(rowDateFields({ caseType: "h1b", lcaFilingDate: "2026-01-05" }).map((f) => f.field)).toEqual(["lcaFilingDate"]);
    expect(rowDateFields({})).toHaveLength(8);
  });
});
