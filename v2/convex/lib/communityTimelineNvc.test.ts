import { describe, expect, it } from "vitest";

import {
  CASE_STOPS,
  DATE_FIELDS,
  NVC_DATES,
  OFFICE_STOPS,
  RECENT_STEPS,
  tellsNvcRow,
  TIMELINE_TEXT_FIELDS,
  timelineTextFields,
  toBoardRow,
  toOfficeRow,
  validateTimeline,
  waitingStage,
  type TimelineInput,
  type TimelineRecord,
} from "./communityTimeline";
import { checkTimeline } from "./communityTimelineNvc";
import { CONSULAR_DATE_FIELDS, GREEN_CARD_FIELD_LABELS } from "./perm/greenCard";

/**
 * A shared timeline finishing abroad gains the National Visa Center's steps (NVC_DATES), before the interview at the
 * consulate and the visa, which a consular timeline already keeps as its interview and its green card. Each switch
 * position is passed in, so these hold the rules whichever way NVC_TIMELINE_OPEN is set; the Privacy Policy holds the
 * switch itself (src/lib/__tests__/policy-covers-switches.test.ts).
 */

const TODAY = "2026-12-07";
const CONSULAR: TimelineInput = { route: "consular", category: "eb2", i140ApprovedOn: "2025-01-10" };
const STEPS = {
  nvcReceivedOn: "2025-02-01",
  nvcWelcomeLetterOn: "2025-02-03",
  nvcFeesPaidOn: "2025-02-10",
  ds260SubmittedOn: "2025-03-01",
  nvcDocumentarilyCompleteOn: "2025-04-15",
};
const rec = (over: Partial<TimelineRecord>): TimelineRecord => ({ public: true, updatedAt: Date.UTC(2026, 10, 1), ...over });

describe("the National Visa Center's steps, with the switch off", () => {
  it("leave the field list the HTTP layer narrows and an edit reads back exactly as it was", () => {
    expect(timelineTextFields(false, false, false, false, [], false, false, false, false, false, false, false)).toBe(TIMELINE_TEXT_FIELDS);
    for (const f of NVC_DATES) expect(TIMELINE_TEXT_FIELDS).not.toContain(f.id);
  });

  it("are refused, each one, and nothing is checked past them", () => {
    for (const f of NVC_DATES) {
      const r = validateTimeline({ ...CONSULAR, [f.id]: "2025-03-01" }, TODAY, false);
      expect(r, f.id).toMatchObject({ ok: false, code: "nvc-held" });
    }
    expect(checkTimeline({ ...CONSULAR, ...STEPS }, TODAY, false)).toMatchObject({ ok: false, code: "nvc-held" });
  });

  it("take a cleared one, so a save that leaves them alone never fails on them", () => {
    const r = validateTimeline({ ...CONSULAR, nvcReceivedOn: null, nvcFeesPaidOn: "" }, TODAY, false);
    expect(r.ok).toBe(true);
    expect(r.ok && Object.keys(r.value).filter((k) => k.startsWith("nvc") || k.startsWith("ds260"))).toEqual([]);
  });

  it("change nothing for a timeline that doesn't carry them", () => {
    const timelines: TimelineInput[] = [
      {},
      { ...CONSULAR, interviewOn: "2025-05-01", greenCardOn: "2025-04-01" },
      { route: "adjustment", i485FiledOn: "2025-01-01", interviewOn: "2025-06-01" },
      { route: "consular", category: "f2a", i130ApprovedOn: "2024-01-01", interviewOn: "2025-01-01" },
      { route: "consular", i485FiledOn: "2025-01-01" },
    ];
    for (const t of timelines) {
      expect(checkTimeline(t, TODAY, false)).toEqual(validateTimeline(t, TODAY));
      expect(checkTimeline(t, TODAY, true)).toEqual(validateTimeline(t, TODAY));
    }
  });
});

describe("the National Visa Center's steps, with the switch on", () => {
  it("are the case form's own steps after USCIS sends the case, in State's order, by the names the case form gives them", () => {
    expect(NVC_DATES.map((f) => f.caseField)).toEqual(CONSULAR_DATE_FIELDS.slice(1, NVC_DATES.length + 1));
    for (const f of NVC_DATES) expect(f.label).toBe(GREEN_CARD_FIELD_LABELS[f.caseField]);
    expect(timelineTextFields(true, false, false, false, [], false, false, false, false, false, false, false)).toEqual([...TIMELINE_TEXT_FIELDS, ...NVC_DATES.map((f) => f.id)]);
  });

  it("are kept on a consular timeline, employment or family", () => {
    const eb = checkTimeline({ ...CONSULAR, ...STEPS, interviewOn: "2025-07-01", greenCardOn: "2025-07-09" }, TODAY, true);
    expect(eb).toMatchObject({ ok: true, value: { ...STEPS, interviewOn: "2025-07-01", greenCardOn: "2025-07-09" } });
    const family = checkTimeline({ route: "consular", category: "f2a", i130ApprovedOn: "2024-06-01", ...STEPS }, TODAY, true);
    expect(family).toMatchObject({ ok: true, value: STEPS });
  });

  it("belong to a case finishing abroad: refused on an adjustment, or with no route given", () => {
    for (const route of ["adjustment", undefined]) {
      const r = validateTimeline({ i140ApprovedOn: "2025-01-10", route, nvcFeesPaidOn: "2025-02-10" }, TODAY, true);
      expect(r, String(route)).toMatchObject({ ok: false, code: "nvc-consular-only", field: "nvcFeesPaidOn" });
      expect(!r.ok && r.message).toBe("NVC fees paid applies to consular processing abroad, not an adjustment in the US.");
    }
  });

  it("refuse a day that isn't one, or one still ahead, like every other date", () => {
    expect(validateTimeline({ ...CONSULAR, ds260SubmittedOn: "2027-01-01" }, TODAY, true)).toMatchObject({ ok: false, code: "date" });
    expect(validateTimeline({ ...CONSULAR, ds260SubmittedOn: "last spring" }, TODAY, true)).toMatchObject({ ok: false, code: "date" });
  });

  it("don't make a timeline on their own, and the refusal says what's missing", () => {
    expect(validateTimeline({ route: "consular", ...STEPS }, TODAY, true)).toMatchObject({
      ok: false,
      code: "no-dates",
      message: "The National Visa Center's dates go with a green card timeline: add at least one I-140, I-130 or interview date too.",
    });
  });

  it("follow State's order, the case form's own rule, naming the later step", () => {
    const out: [Partial<typeof STEPS> & { interviewOn?: string }, string, string][] = [
      [{ nvcReceivedOn: "2025-02-05", nvcWelcomeLetterOn: "2025-02-03" }, "nvcWelcomeLetterOn", "The NVC welcome letter is dated before the National Visa Center case was created."],
      [{ nvcWelcomeLetterOn: "2025-02-03", nvcFeesPaidOn: "2025-02-01" }, "nvcFeesPaidOn", "The NVC fees are dated before the welcome letter."],
      [{ nvcFeesPaidOn: "2025-02-10", ds260SubmittedOn: "2025-02-09" }, "ds260SubmittedOn", "The DS-260 is dated before the NVC fees were paid."],
      [{ ds260SubmittedOn: "2025-03-01", nvcDocumentarilyCompleteOn: "2025-02-28" }, "nvcDocumentarilyCompleteOn", "Documentarily complete is dated before the fees were paid or the DS-260 went in."],
      [{ ds260SubmittedOn: "2025-03-01", interviewOn: "2025-02-28" }, "interviewOn", "The interview is dated before the DS-260 went in."],
      [{ nvcDocumentarilyCompleteOn: "2025-04-15", interviewOn: "2025-04-14" }, "interviewOn", "The interview is dated before the case was documentarily complete."],
    ];
    for (const [dates, field, message] of out) {
      expect(checkTimeline({ ...CONSULAR, ...dates }, TODAY, true), field).toEqual({ ok: false, code: "nvc-order", field, message });
    }
    // The same day passes, as it does on the case form.
    const sameDay = Object.fromEntries(NVC_DATES.map((f) => [f.id, "2025-03-01"]));
    expect(checkTimeline({ ...CONSULAR, ...sameDay, interviewOn: "2025-03-01" }, TODAY, true).ok).toBe(true);
  });

  it("count in no office, case or weekly figure, and join no row that wasn't told", () => {
    const ids = NVC_DATES.map((f) => f.id) as string[];
    for (const list of [DATE_FIELDS.map((f) => f.id), CASE_STOPS.map((s) => s.id), OFFICE_STOPS, RECENT_STEPS.map((s) => s.id)]) {
      expect((list as readonly string[]).filter((id) => ids.includes(id))).toEqual([]);
    }
    const row = rec({ route: "consular", i140ApprovedOn: "2025-01-10", ...STEPS });
    expect(toBoardRow(row)).toEqual(toBoardRow(rec({ route: "consular", i140ApprovedOn: "2025-01-10" })));
    expect(waitingStage(row)).toBe("approved");
  });

  it("are on a listed row only where its save was told so, abroad, and as every other step is: once no date can be read back", () => {
    const told = rec({ route: "consular", i140ApprovedOn: "2025-01-10", ...STEPS, nvcOnRow: true });
    const days = (r: TimelineRecord, today = TODAY, open = true) =>
      toBoardRow(r, false, false, today, undefined, undefined, open).stops.filter((s) => NVC_DATES.some((f) => f.id === s.id)).map((s) => s.fromStart);
    expect(days(told)).toEqual([22, 24, 31, 50, 95]);
    // The row says January 2025, so a step 95 days on waits until 95 days after January 31: May 6.
    expect([days(told, "2025-05-05"), days(told, "2025-05-06")]).toEqual([[22, 24, 31, 50], [22, 24, 31, 50, 95]]);
    expect([days(told, TODAY, false), days({ ...told, nvcOnRow: undefined }), days({ ...told, route: undefined })]).toEqual([[], [], []]);
    expect(toOfficeRow({ ...told, i485FiledOn: "2025-01-10" }).figures).toEqual([]);
  });

  it("are told to the row by a form that has one of them, abroad, while the switch is on", () => {
    expect(tellsNvcRow({ ...CONSULAR, ...STEPS }, true)).toBe(true);
    for (const [f, open] of [[{ ...CONSULAR, ...STEPS }, false], [CONSULAR, true], [{ ...CONSULAR, ds260SubmittedOn: null }, true], [{ ...STEPS, route: "adjustment" }, true]] as const) expect(tellsNvcRow(f, open)).toBe(false);
  });
});
