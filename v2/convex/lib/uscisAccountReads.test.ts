import { describe, expect, it } from "vitest";

import {
  MAX_NOTICES,
  OFFICE_FIELD,
  USCIS_READING_CONSENT_TEXT,
  cleanRead,
  dayStamp,
  easternStamp,
  estimateNow,
  isNoticeTitle,
  knownOffice,
  mergeEstimates,
  mergeNotices,
  mergeUpdates,
  newestStamp,
  noticesEnabled,
  officeFill,
  readingEnabled,
  silentOnFirstRead,
  silentUpdate,
  staleRead,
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
      estimate: null,
      evidence: null,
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

describe("what's kept of a read", () => {
  const R = "IOE0000000000";

  it("keeps every form a road files, the N-400 too", () => {
    for (const [sent, kept] of [["n-400", "N-400"], ["I-821D", "I-821D"], ["I-485J", "I-485J"], ["i-129", "I-129"], ["X-400", null], ["N-4000", null]] as const) {
      expect(cleanRead({ receipt: R, form: sent, updates: [] })?.form, sent).toBe(kept);
    }
  });

  it("takes only real calendar days, never February 31", () => {
    const r = cleanRead({
      receipt: R,
      receivedOn: "2026-02-31",
      updates: [{ on: "2026-02-31", code: "IAF" }, { on: "2026-02-28", code: "FTA0" }],
      notices: [{ on: "2026-02-30", title: "Appointment Scheduled" }],
      stamp: "2026-02-31T10:00:00.000Z",
    })!;
    expect(r.receivedOn).toBeNull();
    expect(r.updates).toEqual([{ on: "2026-02-28", code: "FTA0" }]);
    expect(r.notices).toEqual([]);
    expect(r.stamp).toBeNull();
  });

  it("keeps a status only as one of USCIS's own, so a sentence that names someone never passes", () => {
    expect(cleanRead({ receipt: R, status: "Card Was Mailed To Jane Example", updates: [] })?.status).toBeNull();
    expect(cleanRead({ receipt: R, status: "case was received", updates: [] })?.status).toBe("Case Was Received");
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

  it("is one a day: the same day read again, by a paste that keeps no time or by the extension, is no second one", () => {
    expect(silentUpdate({ ...prev, stamp: dayStamp("2026-12-08") }, read())).toBeNull();
    expect(silentUpdate({ ...prev, stamp: "2026-12-08T20:12:00.000Z" }, read({ stamp: dayStamp("2026-12-08") }))).toBeNull();
    expect(silentUpdate({ ...prev, stamp: dayStamp("2026-12-01") }, read({ stamp: dayStamp("2026-12-08") }))).toBe(dayStamp("2026-12-08"));
  });

  it("is kept from a first read when USCIS's day is past every update, and only then", () => {
    expect(silentOnFirstRead(null, read())).toBe("2026-12-08T20:12:00.000Z");
    expect(silentOnFirstRead(prev, read())).toBeNull();
    expect(silentOnFirstRead(null, read({ stamp: "2026-11-17T20:00:00.000Z" }))).toBeNull();
    expect(silentOnFirstRead(null, read({ updates: [] }))).toBeNull();
    // 9 PM on the 17th in New York is the 18th in London.
    expect(silentOnFirstRead(null, read({ stamp: "2026-11-18T02:00:00.000Z" }))).toBeNull();
  });

  it("is never told for a read older than the newest seen: that's a stale replay", () => {
    expect(staleRead(prev, read({ stamp: "2026-11-30T15:00:00.000Z" }))).toBe(true);
    for (const r of [read(), read({ stamp: "2026-12-01T15:00:00.000Z" }), read({ stamp: null })]) expect(staleRead(prev, r)).toBe(false);
    expect(staleRead({ ...prev, stamp: undefined }, read())).toBe(false);
    expect(newestStamp("2026-12-08T20:12:00.000Z", "2026-12-01T15:00:00.000Z")).toBe("2026-12-08T20:12:00.000Z");
    expect(newestStamp(undefined, "2026-12-01T15:00:00.000Z")).toBe("2026-12-01T15:00:00.000Z");
    expect(newestStamp("2026-12-01T15:00:00.000Z", null)).toBe("2026-12-01T15:00:00.000Z");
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
    // Supplement J is its own form, never the I-485.
    expect(officeFill({ form: "I-485J", office: "NBC" }, undefined, null)).toBeNull();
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

describe("USCIS's own estimate", () => {
  const e = (on: string, days: number | null, step: string | null = null) => ({ on, days, stepDays: null, step });

  it("keeps one a day, the later save in its place, and says how far the decision day moved since the one before", () => {
    const kept = mergeEstimates(mergeEstimates([e("2026-11-20", 90)], e("2026-12-20", 70)), e("2026-12-20", 50));
    expect(kept.map((x) => [x.on, x.days])).toEqual([["2026-11-20", 90], ["2026-12-20", 50]]);
    expect(estimateNow(kept)).toMatchObject({ decisionOn: "2027-02-08", moved: { days: -10, since: "2026-11-20" } });
  });

  it("gives no day and no move when the newest gives no count to a decision, and nothing with none kept", () => {
    expect(estimateNow([e("2026-11-20", 90), { ...e("2026-12-20", null), stepDays: 6 }])).toMatchObject({ decisionOn: null, moved: null });
    expect(estimateNow([])).toBeNull();
  });

  it("takes only a count that can be one and a step that reads as a step", () => {
    const got = (estimate: { on: string; days?: number; stepDays?: number; step?: string }) =>
      cleanRead({ receipt: "IOE0000000001", updates: [], estimate })?.estimate;
    expect(got({ on: "2026-12-20", days: 75, stepDays: 6, step: "Attend biometrics appointment (if necessary)" })).toEqual({ on: "2026-12-20", days: 75, stepDays: 6, step: "Attend biometrics appointment (if necessary)" });
    expect(got({ on: "2026-12-20", days: 75, step: "Call 555 0100" })).toMatchObject({ days: 75, step: null });
    expect(got({ on: "2026-12-20", days: -3 })).toBeNull();
    expect(got({ on: "2026-02-30", days: 10 })).toBeNull();
  });
});
