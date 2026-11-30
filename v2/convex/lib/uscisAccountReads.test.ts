import { describe, expect, it } from "vitest";

import { USCIS_READING_CONSENT_TEXT, cleanRead, mergeUpdates, placeRead, readingEnabled } from "./uscisAccountReads";

describe("cleanRead", () => {
  it("checks every field's shape, and keeps a status only in plain words", () => {
    expect(cleanRead({ receipt: "IOE0000000000", status: "Card Was Mailed To Me", updates: [] })?.status).toBe("Card Was Mailed To Me");
    expect(cleanRead({ receipt: " ioe0000000000 ", form: "i-485", status: "Mailed to a@b.co", receivedOn: "2026-03-01", updates: [{ on: "2026-03-04", code: "IAF" }, { on: "bad", code: "X" }, { on: "2026-03-05", code: "not a code" }] })).toEqual({
      receipt: "IOE0000000000",
      form: "I-485",
      status: null,
      receivedOn: "2026-03-01",
      updates: [{ on: "2026-03-04", code: "IAF" }, { on: "2026-03-05", code: null }],
    });
    expect(cleanRead({ receipt: "IOE00", updates: [] })).toBeNull();
  });
});

describe("mergeUpdates", () => {
  it("keeps each day and code once, oldest first", () => {
    expect(mergeUpdates([{ on: "2026-06-01", code: "FTA0" }], [{ on: "2026-03-04", code: "IAF" }, { on: "2026-06-01", code: "FTA0" }])).toEqual([
      { on: "2026-03-04", code: "IAF" },
      { on: "2026-06-01", code: "FTA0" },
    ]);
  });
});

describe("placeRead", () => {
  const read = cleanRead({ receipt: "IOE0000000000", form: "I-485", receivedOn: "2026-03-01", updates: [] })!;
  const open = (id: string, more: Record<string, unknown> = {}) => ({ _id: id, caseStatus: "i485", ...more });

  it("finds the case that already holds the receipt, whatever its spacing", () => {
    expect(placeRead(read, [open("a"), open("b", { eadReceiptNumber: "ioe-000-000-0000" })])).toEqual({ kind: "held", caseId: "b" });
  });

  it("fills only the one open case of the account's own, and only empty fields", () => {
    expect(placeRead(read, [open("a")])).toEqual({ kind: "fill", caseId: "a", fields: { i485ReceiptNumber: "IOE0000000000", i485ReceiptDate: "2026-03-01" } });
    expect(placeRead(read, [open("a", { i485ReceiptDate: "2026-02-28" })])).toEqual({ kind: "fill", caseId: "a", fields: { i485ReceiptNumber: "IOE0000000000" } });
    expect(placeRead(read, [open("a", { i485ReceiptNumber: "EAC3512345678" })]).kind).toBe("none");
    expect(placeRead(read, [open("a"), open("b")]).kind).toBe("none");
    expect(placeRead(read, [open("a"), open("s", { isSample: true }), open("c", { caseStatus: "closed" })]).kind).toBe("fill");
  });
});

describe("the switch and the consent", () => {
  it("is off unless Convex says on", () => {
    expect([readingEnabled(undefined), readingEnabled("1"), readingEnabled("on")]).toEqual([false, false, true]);
  });
  it("carries the consent line word for word", () => {
    expect(USCIS_READING_CONSENT_TEXT).toBe(
      "Read my USCIS account in this browser. USCIS's account terms say you won't use a third-party tool to reach your account, and USCIS can close an account that does. It's your choice.",
    );
  });
});
