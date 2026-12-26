import { describe, expect, it } from "vitest";

import { checkTimeline } from "./communityTimelineNvc";
import { CONSULATE_STEPS_OPEN, DENIED_DATES_OPEN, FIGURE_DATES, I130_INTERVIEW_OPEN, INTERVIEW_SCHEDULED_OPEN, RFE_DAYS_OPEN, deniedIn, figureDates, figureDatesFor, timelineTextFields, toBoardRow, toOfficeRow, validateTimeline, workDetailsRow, type TimelineInput, type TimelineRecord } from "./communityTimeline";

const TODAY = "2026-12-24";
const save = (input: TimelineInput, open = figureDates(true, true)) =>
  validateTimeline(input, TODAY, undefined, undefined, undefined, undefined, undefined, undefined, open);

describe("a denial and an I-130's interview on a shared timeline", () => {
  it("each has its own switch, and is kept nowhere while it's off", () => {
    expect([DENIED_DATES_OPEN, I130_INTERVIEW_OPEN, INTERVIEW_SCHEDULED_OPEN]).toEqual([true, true, true]);
    expect(figureDates(true, false, false, false).map((f) => f.id)).toEqual(["i140DeniedOn", "i485DeniedOn"]);
    expect(figureDates(false, true, false, false).map((f) => f.id)).toEqual(["i130InterviewOn"]);
    expect(figureDates(false, false, false, true).map((f) => f.id)).toEqual(["interviewScheduledOn"]);
    for (const f of FIGURE_DATES) {
      expect(timelineTextFields(true, true, true, true, [])).not.toContain(f.id);
      expect(timelineTextFields()).toContain(f.id);
      expect(save({ i485FiledOn: "2025-01-02", [f.id]: "2026-01-02" }, [])).toMatchObject({ ok: false, code: "figure-date-held", field: f.id });
      expect(save({ i485FiledOn: "2025-01-02", [f.id]: null }, [])).toMatchObject({ ok: true });
    }
  });

  it("asks each road for its own", () => {
    const ids = (route: string, basis: "employment" | "family") => figureDatesFor(route, basis, figureDates(true, true, false, false)).map((f) => f.id);
    expect(ids("adjustment", "employment")).toEqual(["i140DeniedOn", "i485DeniedOn"]);
    expect(ids("consular", "employment")).toEqual(["i140DeniedOn"]);
    expect(ids("adjustment", "family")).toEqual(["i485DeniedOn", "i130InterviewOn"]);
    expect(ids("consular", "family")).toEqual(["i130InterviewOn"]);
  });

  it("refuses a day before its filing, one filing both approved and denied, and a denied I-485 abroad", () => {
    const niw = { category: "eb2-niw", route: "adjustment", i140FiledOn: "2025-03-01" };
    expect(save({ ...niw, i140DeniedOn: "2025-02-28" })).toMatchObject({ code: "figure-date-order" });
    expect(save({ ...niw, i140DeniedOn: "2025-09-01", i140ApprovedOn: "2025-10-01" })).toMatchObject({ code: "figure-date-order" });
    expect(save({ ...niw, i140DeniedOn: "2025-03-01" })).toMatchObject({ ok: true });
    expect(save({ ...niw, route: "consular", i485DeniedOn: "2025-09-01" })).toMatchObject({ code: "adjustment-only" });
    const spouse = { category: "f2a", route: "adjustment", i130FiledOn: "2025-03-01" };
    expect(save({ ...spouse, i130InterviewOn: "2025-09-02", i130ApprovedOn: "2025-09-01" })).toMatchObject({ code: "figure-date-order" });
    expect(save({ ...spouse, i130InterviewOn: "2025-09-01", i130ApprovedOn: "2025-09-01" })).toMatchObject({ ok: true });
  });

  it("asks for a filing day when the denial is alone, and drops the other kind of case's day", () => {
    expect(save({ category: "eb2-niw", i140DeniedOn: "2025-09-01" })).toMatchObject({ code: "no-dates", message: "Add the day it was filed too." });
    const kept = save({ category: "f2a", i130FiledOn: "2025-01-01", i140DeniedOn: "2025-09-01" });
    expect(kept.ok && kept.value.i140DeniedOn).toBeUndefined();
  });

  it("counts a denied NIW as denied in the totals", () => {
    const r = { public: true, category: "eb2-niw", workField: "computing", i140DeniedOn: "2025-09-01" } as const;
    expect(deniedIn(r)).toBe(true);
    expect(workDetailsRow(r)).toMatchObject({ i140RfeDenied: true, i140Approved: false });
  });
});

describe("a listed row with a denial or an I-130's interview", () => {
  const rec = (r: object) => ({ public: true, updatedAt: 0, route: "adjustment", ...r }) as unknown as TimelineRecord;
  const drawn = (r: TimelineRecord, today = TODAY) => toBoardRow(r, false, false, today).stops.flatMap((s) => (typeof s.fromStart === "number" ? [[s.id, s.fromStart]] : []));

  it("says each as days, never its date, and draws no green card beside a denial", () => {
    const denied = rec({ category: "eb2-niw", i140FiledOn: "2025-01-10", i485FiledOn: "2025-01-20", i140DeniedOn: "2025-09-01", greenCardOn: "2026-02-01" });
    expect(drawn(denied)).toEqual([["i140FiledOn", 0], ["i485FiledOn", 10], ["i140DeniedOn", 234]]);
    expect(toOfficeRow(denied, TODAY)).toMatchObject({ figures: [{ id: "i140DeniedOn", day: 224 }] });
    expect(toOfficeRow(denied, TODAY).stops.find((s) => s.id === "greenCardOn")?.day).toBeNull();
    const family = rec({ category: "f2a", i130FiledOn: "2025-01-10", i130InterviewOn: "2025-09-01" });
    expect(drawn(family)).toEqual([["i130FiledOn", 0], ["i130InterviewOn", 234]]);
    expect(JSON.stringify([denied, family].flatMap((r) => [toBoardRow(r, true, true, TODAY), toOfficeRow(r, TODAY)]))).not.toMatch(/20\d\d-\d\d-\d\d/);
  });

  it("waits until the row's month can't date it, with what an RFE's end would say", () => {
    const r = rec({ category: "eb2-niw", i485FiledOn: "2025-01-10", i485DeniedOn: "2025-09-01", rfeForm: "i485", rfeOutcome: "denied" });
    // 234 days after January 31, 2025 is September 22.
    expect(drawn(r, "2025-09-21")).toEqual([["i485FiledOn", 0]]);
    expect(toBoardRow(r, false, false, "2025-09-21").rfe?.outcome).toBeNull();
    expect(toOfficeRow(r, "2025-09-21")).toMatchObject({ figures: [], rfe: { outcome: null } });
    expect(drawn(r, "2025-09-22")).toEqual([["i485FiledOn", 0], ["i485DeniedOn", 234]]);
    expect(toBoardRow(r, false, false, "2025-09-22").rfe?.outcome).toBe("denied");
  });
});

describe("the day someone was told their interview was scheduled", () => {
  const us = { category: "eb2", route: "adjustment", i485FiledOn: "2025-01-10", interviewScheduledOn: "2025-08-01", interviewOn: "2025-09-03" };
  const abroad = { category: "eb3", route: "consular", i140FiledOn: "2025-01-10", interviewScheduledOn: "2025-08-01", interviewOn: "2025-09-03" };
  const drawn = (r: object, today = TODAY, open = figureDates()) =>
    toBoardRow({ public: true, updatedAt: 0, ...r } as unknown as TimelineRecord, false, false, today, open).stops.find((s) => s.id === "interviewScheduledOn")?.fromStart;

  it("is kept on either road, with the interview still ahead too", () => {
    for (const t of [us, abroad, { ...us, interviewOn: null }, { ...abroad, interviewOn: null }]) expect(save(t)).toMatchObject({ ok: true, value: { interviewScheduledOn: "2025-08-01" } });
    expect(save({ ...us, interviewScheduledOn: us.interviewOn })).toMatchObject({ ok: true });
  });

  it("comes after the filing and before the interview", () => {
    for (const t of [us, abroad]) {
      expect(save({ ...t, interviewScheduledOn: "2025-01-09" })).toMatchObject({ code: "figure-date-order", field: "interviewScheduledOn" });
      expect(save({ ...t, interviewScheduledOn: "2025-09-04" })).toMatchObject({ code: "figure-date-order", field: "interviewScheduledOn" });
    }
    expect(save({ category: "f2a", route: "consular", i130FiledOn: "2025-08-02", interviewScheduledOn: "2025-08-01" })).toMatchObject({ code: "figure-date-order" });
  });

  it("goes with a waived interview, whose box the form hides", () => {
    const kept = save({ ...us, interview: "waived", interviewOn: null });
    expect(kept.ok && kept.value.interviewScheduledOn).toBeUndefined();
  });

  it("is days on both lists, never a date, once the row's month can't give it away", () => {
    // 203 days after January 31, 2025 is August 22.
    expect([drawn(us), drawn(abroad), drawn(us, "2025-08-21"), drawn(us, "2025-08-22"), drawn(us, TODAY, [])]).toEqual([203, 203, undefined, 203, undefined]);
    const rec = { public: true, updatedAt: 0, ...us } as unknown as TimelineRecord;
    expect(toOfficeRow(rec, TODAY).figures).toEqual([{ id: "interviewScheduledOn", day: 203 }]);
    expect(toOfficeRow(rec, "2025-08-21").figures).toEqual([]);
    expect(JSON.stringify([toBoardRow(rec, true, true, TODAY), toOfficeRow(rec, TODAY)])).not.toMatch(/20\d\d-\d\d-\d\d/);
  });
});

describe("the days that refine a step, on a listed row", () => {
  const rec = {
    public: true, updatedAt: 0, category: "f2a", route: "adjustment", premium: true, i140FiledOn: "2025-01-10", i485FiledOn: "2025-01-10",
    premiumOn: "2025-03-01", officeMovedOn: "2025-04-01", interviewOn: "2025-06-02", interview: "held", interviewCovered: "both",
    greenCardOn: "2025-06-20", cardArrivedOn: "2025-07-01",
  } as unknown as TimelineRecord;
  const extra = (day: string) => toBoardRow(rec, false, false, day).stops.flatMap((s) => (["premiumOn", "officeMovedOn", "cardArrivedOn"].includes(s.id) ? [[s.id, s.fromStart]] : []));

  it("shows each as days on both lists, with what the interview covered", () => {
    expect(extra(TODAY)).toEqual([["premiumOn", 50], ["officeMovedOn", 81], ["cardArrivedOn", 172]]);
    expect(toBoardRow(rec, false, false, TODAY)).toMatchObject({ covered: "both", premium: true });
    expect(toOfficeRow(rec, TODAY)).toMatchObject({ covered: "both", figures: [{ id: "premiumOn", day: 50 }, { id: "officeMovedOn", day: 81 }, { id: "cardArrivedOn", day: 172 }] });
    expect(JSON.stringify([toBoardRow(rec, true, true, TODAY), toOfficeRow(rec, TODAY)])).not.toMatch(/20\d\d-\d\d-\d\d/);
  });

  it("holds each back while the row's month could date it, with what it implies", () => {
    // 50 days after January 31, 2025 is March 22; the interview, at 143, is June 23.
    expect(extra("2025-03-21")).toEqual([]);
    expect(toBoardRow(rec, false, false, "2025-03-21")).toMatchObject({ covered: null, premium: null });
    expect(extra("2025-03-22")).toEqual([["premiumOn", 50]]);
    expect(toBoardRow(rec, false, false, "2025-06-22").covered).toBeNull();
    expect(toBoardRow(rec, false, false, "2025-06-23").covered).toBe("both");
  });
});

describe("an RFE's days, on a listed row", () => {
  const rec = {
    public: true, updatedAt: 0, category: "eb2", route: "adjustment", i140FiledOn: "2025-01-10", i485FiledOn: "2025-01-10",
    rfeForm: "i140", rfeIssuedOn: "2025-03-01", rfeRespondedOn: "2025-04-01", rfeOutcome: "approved",
    moreRfes: [{ form: "i485", reason: "medical", issuedOn: "2025-06-02", respondedOn: "2025-06-20", outcome: "approved" }],
  } as unknown as TimelineRecord;
  const rfes = (day: string, open = true) => toBoardRow(rec, false, false, day, undefined, open).rfes.map((e) => [e.form, e.issuedDay, e.answeredDay, e.outcome]);

  it("says no day on either list while the switch is off, and still the RFE and how it ended", () => {
    expect(rfes(TODAY, false)).toEqual([["i140", null, null, "approved"], ["i485", null, null, "approved"]]);
    expect(toBoardRow(rec, false, false, TODAY, undefined, false).rfe).toEqual({ form: "i140", outcome: "approved", issuedDay: null, answeredDay: null });
    expect(toOfficeRow(rec, TODAY, undefined, false).rfe).toEqual({ outcome: "approved", issuedDay: null, answeredDay: null });
  });

  it("never sends what the request asked for: that's only counted", () => {
    expect(JSON.stringify([toBoardRow(rec, false, false, TODAY), toOfficeRow(rec, TODAY)])).not.toMatch(/reason|medical/);
  });

  it("follows its own switch when a list is read", () => {
    expect(toBoardRow(rec, false, false, TODAY).rfes).toEqual(toBoardRow(rec, false, false, TODAY, undefined, RFE_DAYS_OPEN).rfes);
    expect(toOfficeRow(rec, TODAY)).toEqual(toOfficeRow(rec, TODAY, undefined, RFE_DAYS_OPEN));
  });

  it("shows each as days on both lists once it's on, never a date", () => {
    expect(rfes(TODAY)).toEqual([["i140", 50, 81, "approved"], ["i485", 143, 161, "approved"]]);
    expect(toOfficeRow(rec, TODAY, undefined, true).rfe).toEqual({ outcome: "approved", issuedDay: 143, answeredDay: 161 });
    expect(JSON.stringify([toBoardRow(rec, true, true, TODAY, undefined, true), toOfficeRow(rec, TODAY, undefined, true)])).not.toMatch(/20\d\d-\d\d-\d\d/);
  });

  it("leaves out an RFE too new to show, and an answer too new with how it ended", () => {
    // Counted from January 31, 2025: day 50 is March 22, 81 April 22, 143 June 23, 161 July 11.
    expect(rfes("2025-03-21")).toEqual([]);
    expect(toBoardRow(rec, false, false, "2025-03-21").rfe).toBeNull();
    expect(rfes("2025-03-22")).toEqual([["i140", 50, null, null]]);
    expect(rfes("2025-06-22")).toEqual([["i140", 50, 81, "approved"]]);
    expect(toOfficeRow(rec, "2025-06-22").rfe).toBeNull();
    expect(rfes("2025-07-10")[1]).toEqual(["i485", 143, null, null]);
    expect(rfes("2025-07-11")[1]).toEqual(["i485", 143, 161, "approved"]);
  });

  it("keeps an RFE with no day, saying none", () => {
    const bare = { ...rec, rfeIssuedOn: undefined, rfeRespondedOn: undefined, moreRfes: undefined } as TimelineRecord;
    expect(toBoardRow(bare, false, false, TODAY).rfes).toEqual([{ form: "i140", outcome: "approved", issuedDay: null, answeredDay: null }]);
  });
});

describe("the consulate's steps after its interview", () => {
  const open = figureDates(false, false, true, false);
  const check = (input: TimelineInput) => checkTimeline(input, TODAY, true, undefined, undefined, open);
  const abroad = { category: "eb3", route: "consular", interviewOn: "2026-03-02" };
  const whole = {
    ...abroad,
    consularAdminProcessingOn: "2026-03-02",
    holdReason: "documents",
    consularDocumentsSentOn: "2026-03-20",
    greenCardOn: "2026-05-01",
    passportReturnedOn: "2026-05-06",
    usEntryOn: "2026-06-10",
  };

  it("wait for one switch, the reason with them", () => {
    expect(CONSULATE_STEPS_OPEN).toBe(true);
    expect(timelineTextFields()).toContain("holdReason");
    expect(timelineTextFields(true, true, true, true, [], true, false)).not.toContain("holdReason");
    expect(timelineTextFields(true, true, true, true, open, true, false, false).slice(-5)).toEqual([...open.map((f) => f.id), "holdReason"]);
    expect(save({ ...abroad, holdReason: "admin" }, [])).toMatchObject({ code: "hold-reason-held" });
    expect(save({ ...abroad, holdReason: null }, [])).toMatchObject({ ok: true });
  });

  it("keeps the whole road, for a job case and a family one", () => {
    expect(check(whole)).toMatchObject({ ok: true, value: whole });
    expect(check({ ...whole, category: "f2a" })).toMatchObject({ ok: true, value: { usEntryOn: "2026-06-10" } });
    expect(check({ ...whole, passportReturnedOn: "2026-05-01", usEntryOn: "2026-05-01" })).toMatchObject({ ok: true });
  });

  it.each([
    ["a 221(g) before the interview", { consularAdminProcessingOn: "2026-03-01" }],
    ["documents sent before the 221(g)", { consularDocumentsSentOn: "2026-03-01" }],
    ["documents sent after the visa", { consularDocumentsSentOn: "2026-05-02" }],
    ["a 221(g) after the visa", { consularAdminProcessingOn: "2026-05-02", consularDocumentsSentOn: null }],
    ["the passport back before the visa", { passportReturnedOn: "2026-04-30" }],
    ["the passport back after the entry", { passportReturnedOn: "2026-06-11" }],
    ["the entry before the visa", { usEntryOn: "2026-04-30", passportReturnedOn: null }],
  ])("refuses %s", (_, change) => {
    expect(check({ ...whole, ...change })).toMatchObject({ ok: false, code: "figure-date-order" });
  });

  it("refuses a 221(g) before the National Visa Center finished, by the case form's rule, with no interview day given", () => {
    const early = { category: "eb3", route: "consular", i140FiledOn: "2025-01-02", nvcDocumentarilyCompleteOn: "2026-02-01", consularAdminProcessingOn: "2026-01-15" };
    expect(check(early)).toMatchObject({ ok: false, code: "nvc-order", field: "consularAdminProcessingOn" });
  });

  it("asks for the day each one needs", () => {
    expect(check({ ...abroad, holdReason: "admin" })).toMatchObject({ code: "hold-reason-alone" });
    expect(check({ ...abroad, consularDocumentsSentOn: "2026-03-20" })).toMatchObject({ code: "figure-date-alone" });
    expect(check({ ...abroad, usEntryOn: "2026-06-10" })).toMatchObject({ code: "figure-date-alone" });
  });

  it("are on a listed timeline's row as days from its first step, never a date or the reason", () => {
    const rec = { ...whole, i140FiledOn: "2025-01-10", public: true, updatedAt: 0 } as unknown as TimelineRecord;
    const steps = (r: TimelineRecord, today: string, on = open) =>
      toBoardRow(r, false, false, today, on).stops.flatMap((s) => (open.some((f) => f.id === s.id) ? [[s.id, s.fromStart]] : []));
    expect(steps(rec, "2026-12-24")).toEqual([
      ["consularAdminProcessingOn", 416],
      ["consularDocumentsSentOn", 434],
      ["passportReturnedOn", 481],
      ["usEntryOn", 516],
    ]);
    const said = JSON.stringify([toBoardRow(rec, true, true, "2026-12-24"), toOfficeRow({ ...rec, fieldOffice: "HAR" } as TimelineRecord, "2026-12-24")]);
    expect(said).not.toMatch(/20\d\d-\d\d-\d\d|holdReason|documents"/);
    // The I-140's month is still open when it could hide which day a step fell on: 516 days after January 31, 2025 is July 1.
    expect(steps(rec, "2026-06-30").slice(-1)[0]).toEqual(["usEntryOn", null]);
    expect(steps(rec, "2026-07-01").slice(-1)[0]).toEqual(["usEntryOn", 516]);
    expect(steps(rec, "2026-12-24", [])).toEqual([]);
    expect(steps({ ...rec, route: "adjustment" }, "2026-12-24")).toEqual([]);
  });

  it("never start a row or give it its month", () => {
    const only = { route: "consular", usEntryOn: "2026-06-10", public: true, updatedAt: 0 } as unknown as TimelineRecord;
    expect(toBoardRow(only, false, false, "2026-12-24")).toMatchObject({ start: null, filedMonth: null });
  });

  it("are never on an adjustment", () => {
    for (const f of open) {
      expect(check({ category: "eb3", route: "adjustment", i485FiledOn: "2025-01-02", greenCardOn: "2026-01-02", [f.id]: "2026-03-01" })).toMatchObject({ code: "consulate-only", field: f.id });
    }
    expect(check({ category: "eb3", route: "adjustment", i485FiledOn: "2025-01-02", holdReason: "admin" })).toMatchObject({ code: "consulate-only" });
  });
});
