import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { update } from "../../../../convex/cases";
import { NULLABLE_FIELDS, prepareUpdatePayload } from "../prepareUpdatePayload";

/**
 * A field the server takes as cleared and the form doesn't send as cleared keeps its old value while the screen shows
 * it empty: the priority date kept from an earlier I-140 did (Dec 2026). The server's own list is read, so a field
 * added there and not here fails.
 */
type ArgJson = { type: "object"; value: Record<string, { fieldType: { type: string; value?: { type: string }[] } }> };

const args = JSON.parse((update as unknown as { exportArgs(): string }).exportArgs()) as ArgJson;
const takesNull = Object.entries(args.value)
  .filter(([, f]) => f.fieldType.type === "union" && f.fieldType.value?.some((m) => m.type === "null"))
  .map(([name]) => name);

/** The edit form's own fields. The other roads' (asylum, TPS, N-400...) are edited in place, which sends null itself. */
const schema = readFileSync("src/lib/forms/case-form-schema.ts", "utf8");
const onTheForm = (field: string) => new RegExp(`\\b${field}\\b`).test(schema);
/** Chosen once when the case is made. */
const CHOSEN_ONCE = new Set(["caseType"]);

describe("every field the server can clear, the edit form can clear", () => {
  it("reads the server's list", () => {
    expect(takesNull.length).toBeGreaterThan(40);
    expect(takesNull).toContain("i140ReceiptDate");
  });

  it("clears every field on the form the server can clear, and nothing the server refuses", () => {
    expect(takesNull.filter(onTheForm).length).toBeGreaterThan(40);
    expect(takesNull.filter((f) => onTheForm(f) && !NULLABLE_FIELDS.has(f) && !CHOSEN_ONCE.has(f))).toEqual([]);
    expect([...NULLABLE_FIELDS].filter((f) => !takesNull.includes(f))).toEqual([]);
  });

  it("sends an emptied date as cleared", () => {
    expect(prepareUpdatePayload({ retainedPriorityDate: undefined, i140ReceiptDate: undefined })).toEqual({ retainedPriorityDate: null, i140ReceiptDate: null });
  });

  it("sends a box emptied by hand as cleared, and an emptied employer as empty text", () => {
    expect(prepareUpdatePayload({ socCode: "", socTitle: "", ebCategory: "", employerName: "" })).toEqual({ socCode: null, socTitle: null, ebCategory: null, employerName: "" });
  });
});
