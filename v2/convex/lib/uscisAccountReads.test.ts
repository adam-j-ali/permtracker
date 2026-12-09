import { describe, expect, it } from "vitest";

import { USCIS_READING_CONSENT_TEXT, cleanRead, mergeUpdates, placeRead, readingEnabled, silentUpdate, easternStamp } from "./uscisAccountReads";

describe("cleanRead", () => {
  it("checks every field's shape, and keeps a status only in plain words", () => {
    expect(cleanRead({ receipt: "IOE0000000000", status: "Card Was Mailed To Me", updates: [] })?.status).toBe("Card Was Mailed To Me");
    expect(cleanRead({ receipt: " ioe0000000000 ", form: "i-485", status: "Mailed to a@b.co", receivedOn: "2026-03-01", updates: [{ on: "2026-03-04", code: "IAF" }, { on: "bad", code: "X" }, { on: "2026-03-05", code: "not a code" }] })).toEqual({
      receipt: "IOE0000000000",
      form: "I-485",
      status: null,
      receivedOn: "2026-03-01",
      updates: [{ on: "2026-03-04", code: "IAF" }, { on: "2026-03-05", code: null }],
      stamp: null,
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

describe("silent updates", () => {
  const prev = { stamp: "2026-12-01T15:00:00.000Z", status: "Case Was Received", updates: [{ on: "2026-11-17", code: "FTA0" }] };
  const read = (over: Partial<Parameters<typeof cleanRead>[0]> = {}) =>
    cleanRead({ receipt: "IOE0000000000", status: "Case Was Received", updates: [{ on: "2026-11-17", code: "FTA0" }], stamp: "2026-12-08T20:12:00.000Z", ...over })!;

  it("keeps USCIS's timestamp only in its own shape", () => {
    expect(read().stamp).toBe("2026-12-08T20:12:00.000Z");
    expect(read({ stamp: "Dec 8" }).stamp).toBeNull();
    expect(read({ stamp: "2026-12-08T20:12:00.000Z5551234" }).stamp).toBeNull();
  });

  it("is a newer timestamp with no new event and the same status", () => {
    expect(silentUpdate(prev, read())).toBe("2026-12-08T20:12:00.000Z");
  });

  it("is never a first read, an older or equal timestamp, a new event or a new status", () => {
    expect(silentUpdate(null, read())).toBeNull();
    expect(silentUpdate({ ...prev, stamp: undefined }, read())).toBeNull();
    expect(silentUpdate(prev, read({ stamp: "2026-12-01T15:00:00.000Z" }))).toBeNull();
    expect(silentUpdate(prev, read({ stamp: "2026-11-30T15:00:00.000Z" }))).toBeNull();
    expect(silentUpdate(prev, read({ updates: [{ on: "2026-11-17", code: "FTA0" }, { on: "2026-12-08", code: "H008" }] }))).toBeNull();
    expect(silentUpdate(prev, read({ status: "Case Was Approved" }))).toBeNull();
    expect(silentUpdate(prev, read({ stamp: null }))).toBeNull();
  });
});

describe("easternStamp", () => {
  it("prints USCIS's UTC timestamp in Eastern time", () => {
    expect(easternStamp("2026-12-08T20:12:00.000Z")).toBe("Dec 8, 2026 at 3:12 PM ET");
    expect(easternStamp("2026-12-09T03:30:00.000Z")).toBe("Dec 8, 2026 at 10:30 PM ET");
  });
});
