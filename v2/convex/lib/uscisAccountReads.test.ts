import { describe, expect, it } from "vitest";

import {
  MAX_NOTICES,
  OFFICE_FIELD,
  USCIS_READING_CONSENT_TEXT,
  cleanRead,
  easternStamp,
  isNoticeTitle,
  knownOffice,
  mergeNotices,
  mergeUpdates,
  noticesEnabled,
  officeFill,
  placeRead,
  readingEnabled,
  silentUpdate,
} from "./uscisAccountReads";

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
      notices: [],
      office: null,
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

describe("a case's notices and its office", () => {
  const R = "IOE0000000001";
  const withNotices = (notices: { on: string; title: string; form?: string | null }[], office: string | null = null) =>
    cleanRead({ receipt: R, form: "I-485", updates: [], notices, office })!;

  it("keeps a notice whole or not at all: a real day and a title in plain words", () => {
    expect(
      withNotices([
        { on: "2026-06-19", title: " Appointment Scheduled " },
        { on: "2026-08-01", title: "I-765 C09 Standalone Approval", form: "i-765" },
        { on: "June 3", title: "Account Acceptance Notice" },
        { on: "2026-06-04", title: "Mailed to EXAMPLE, JANE" },
        { on: "2026-06-05", title: "Letter 4400000001" },
        { on: "2026-06-06", title: "jane@example.com" },
        { on: "2026-06-07", title: "x" },
      ]).notices,
    ).toEqual([
      { on: "2026-06-19", title: "Appointment Scheduled", form: null },
      { on: "2026-08-01", title: "I-765 C09 Standalone Approval", form: "I-765" },
    ]);
    expect(isNoticeTitle("Request for Evidence")).toBe(true);
    expect(isNoticeTitle("Notice 12345")).toBe(false);
  });

  it("merges notices by day and title, oldest first, the newest MAX_NOTICES kept", () => {
    const a = { on: "2026-06-19", title: "Appointment Scheduled", form: null };
    const b = { on: "2026-06-03", title: "Account Acceptance Notice", form: "I-485" };
    expect(mergeNotices([a], [b, { ...a, form: "I-485" }])).toEqual([b, { ...a, form: "I-485" }]);
    const many = Array.from({ length: MAX_NOTICES + 5 }, (_, i) => ({ on: `2026-01-${String((i % 28) + 1).padStart(2, "0")}`, title: `Notice ${i}`, form: null }));
    expect(mergeNotices([], many)).toHaveLength(MAX_NOTICES);
  });

  it("keeps an office only by a code the office list holds", () => {
    expect(withNotices([], "nbc").office).toBe("NBC");
    expect(withNotices([], "FOD").office).toBeNull();
    expect(knownOffice("Nebraska Service Center")).toBeNull();
  });

  it("fills an I-485's field office only when empty and never filled before, and follows a move only over its own", () => {
    const read = { form: "I-485", office: "NBC" };
    expect(officeFill(read, undefined, null)).toBe("NBC");
    expect(officeFill(read, "", { office: undefined, filled: [] })).toBe("NBC");
    // A value the person typed stays, whatever USCIS says.
    expect(officeFill(read, "HAR", null)).toBeNull();
    expect(officeFill(read, "HAR", { office: "NSC", filled: ["i485ReceiptNumber"] })).toBeNull();
    // One this reading put there follows the case to its new office; one the person cleared stays cleared.
    expect(officeFill(read, "NSC", { office: "NSC", filled: [OFFICE_FIELD] })).toBe("NBC");
    expect(officeFill(read, "NBC", { office: "NBC", filled: [OFFICE_FIELD] })).toBeNull();
    expect(officeFill(read, "", { office: "NSC", filled: [OFFICE_FIELD] })).toBeNull();
    expect(officeFill(read, "HAR", { office: "NSC", filled: [OFFICE_FIELD] })).toBeNull();
    // Only an I-485's office is the I-485's field office.
    expect(officeFill({ form: "I-765", office: "NBC" }, undefined, null)).toBeNull();
    expect(officeFill({ form: "I-485", office: null }, undefined, null)).toBeNull();
  });

  it("is off unless its own switch says on", () => {
    expect([noticesEnabled(undefined), noticesEnabled("true"), noticesEnabled("on")]).toEqual([false, false, true]);
  });
});

describe("easternStamp", () => {
  it("prints USCIS's UTC timestamp in Eastern time", () => {
    expect(easternStamp("2026-12-08T20:12:00.000Z")).toBe("Dec 8, 2026 at 3:12 PM ET");
    expect(easternStamp("2026-12-09T03:30:00.000Z")).toBe("Dec 8, 2026 at 10:30 PM ET");
  });
});
