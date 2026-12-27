import { describe, expect, it } from "vitest";

import {
  BIOMETRICS_OUTCOME_OPEN,
  CONTACT_KINDS,
  DETAIL_DATES,
  coveredInterviews,
  INTERVIEW_FOR_OPEN,
  INTERVIEW_OUTCOMES,
  MAX_CONTACTS,
  METRIC_MIN_N,
  TIMELINE_TEXT_FIELDS,
  biometricsShare,
  contactOutcomes,
  familyInterviewShare,
  interviewShare,
  timelineTextFields,
  toBoardRow,
  toOfficeRow,
  validateTimeline,
  type TimelineRecord,
} from "./communityTimeline";

/**
 * The details the I-485 crowd asks about: the day premium was requested, the move to a field office, the card in the
 * mail, whether the interview was waived, and what people did to move a case (a service request, an Emma chat, a
 * call, a congressional inquiry, the Ombudsman, an expedite request).
 */

const TODAY = "2026-11-18";
const rec = (over: Partial<TimelineRecord>): TimelineRecord => ({ public: true, updatedAt: Date.UTC(2026, 10, 1), ...over });
const base = { i485FiledOn: "2026-01-05" };

describe("the detail dates and the interview answer", () => {
  it("are text fields the HTTP layer narrows and an edit reads back", () => {
    for (const f of [...DETAIL_DATES.map((d) => d.id), "interview"]) expect(TIMELINE_TEXT_FIELDS).toContain(f);
    expect(INTERVIEW_OUTCOMES.map((o) => o.id)).toEqual(["held", "waived"]);
  });

  it("drop a premium date when premium isn't ticked", () => {
    const r = validateTimeline({ ...base, i140FiledOn: "2025-10-01", premiumOn: "2025-12-01" }, TODAY);
    expect(r.ok && "premiumOn" in r.value).toBe(false);
  });

  it("are saved when they fit the other dates", () => {
    const r = validateTimeline(
      {
        ...base,
        premium: true,
        i140FiledOn: "2025-10-01",
        premiumOn: "2025-12-01",
        i140ApprovedOn: "2025-12-20",
        officeMovedOn: "2026-05-02",
        greenCardOn: "2026-09-01",
        cardArrivedOn: "2026-09-15",
        interview: "waived",
      },
      TODAY,
    );
    expect(r.ok && r.value).toMatchObject({ premiumOn: "2025-12-01", officeMovedOn: "2026-05-02", cardArrivedOn: "2026-09-15", interview: "waived" });
  });

  it("refuses each one that contradicts another date", () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ premium: true, i140FiledOn: "2025-10-01", premiumOn: "2025-09-01" }, "premium-order"],
      [{ greenCardOn: "2026-09-01", cardArrivedOn: "2026-08-01" }, "card-order"],
      [{ officeMovedOn: "2025-12-01" }, "office-order"],
      [{ interview: "waived", interviewOn: "2026-06-01" }, "interview-waived-date"],
      [{ interview: "skipped" }, "choice"],
      [{ route: "consular", i140FiledOn: "2025-10-01", officeMovedOn: "2026-02-01", i485FiledOn: undefined }, "adjustment-only"],
    ];
    for (const [over, code] of cases) expect(validateTimeline({ ...base, ...over }, TODAY), code).toMatchObject({ ok: false, code });
  });
});

describe("how biometrics went", () => {
  const save = (over: Record<string, unknown>, open = true) => validateTimeline({ ...base, ...over }, TODAY, true, open);

  it("is taken now, and would be refused and left out of the fields read with its switch off", () => {
    expect(BIOMETRICS_OUTCOME_OPEN).toBe(true);
    expect(save({ biometrics: "reused" }, false)).toMatchObject({ ok: false, code: "biometrics-held" });
    expect(timelineTextFields(true, false)).not.toContain("biometrics");
    expect(timelineTextFields(true, true)).toContain("biometrics");
  });

  it("holds a day only for an appointment that was attended, and only for an adjustment", () => {
    expect(save({ biometrics: "attended", biometricsOn: "2026-02-10" }).ok).toBe(true);
    expect(save({ biometrics: "reused" }).ok).toBe(true);
    for (const biometrics of ["reused", "waived"]) expect(save({ biometrics, biometricsOn: "2026-02-10" })).toMatchObject({ ok: false, code: "biometrics-no-date" });
    expect(save({ biometrics: "waived", route: "consular", i140FiledOn: "2025-10-01", i485FiledOn: undefined })).toMatchObject({ ok: false, code: "biometrics-consular" });
  });

  it("is counted apart, never as a wait", () => {
    const rows = [rec({ ...base, biometrics: "reused" }), rec({ ...base, biometrics: "waived" }), rec({ ...base, biometricsOn: "2026-02-10" }), rec(base), rec({ biometrics: "reused", hiddenAt: 1 })];
    expect(biometricsShare(rows)).toEqual({ answered: 3, reused: 1, waived: 1 });
  });
});

describe("who the interview was for", () => {
  const save = (over: Record<string, unknown>, open = true) => validateTimeline({ ...base, ...over }, TODAY, true, true, true, true, true, open);

  it("is taken now, and would be refused and left out of the fields read with its switch off", () => {
    expect(INTERVIEW_FOR_OPEN).toBe(true);
    expect(save({ interview: "held", interviewFor: "family" }, false)).toMatchObject({ ok: false, code: "interview-for-held" });
    expect(timelineTextFields(true, true, true, false)).not.toContain("interviewFor");
    expect(timelineTextFields(true, true, true, true)).toContain("interviewFor");
  });

  it("belongs to an interview that was held, and leaves its day alone", () => {
    expect(save({ interview: "held", interviewOn: "2026-06-01", interviewFor: "family" })).toMatchObject({ ok: true, value: { interviewOn: "2026-06-01", interviewFor: "family" } });
    for (const interview of ["waived", undefined]) expect(save({ interview, interviewFor: "family" })).toMatchObject({ ok: false, code: "interview-for-waived" });
  });

  it("is counted only over the interviews that say", () => {
    const held = { ...base, interview: "held" as const };
    const rows = [rec({ ...held, interviewFor: "family" }), rec({ ...held, interviewFor: "own" }), rec(held), rec({ ...held, interviewFor: "family", hiddenAt: 1 })];
    expect(familyInterviewShare(rows)).toEqual({ answered: 2, family: 1 });
  });
});

describe("one interview for the I-130 and the I-485", () => {
  const family = { ...base, category: "family-ir", i130FiledOn: "2025-10-01", i140FiledOn: undefined, i140ApprovedOn: undefined, interview: "held", interviewCovered: "both" };
  const save = (over: Record<string, unknown>, open = true) => validateTimeline({ ...family, ...over }, TODAY, true, true, true, true, true, false, [], open);
  const kept = (over: Record<string, unknown>) => {
    const r = save(over);
    expect(r, JSON.stringify(over)).toMatchObject({ ok: true });
    return r.ok ? r.value.interviewCovered : "refused";
  };

  it("is taken now, and would be refused and left out of the fields read with its switch off", () => {
    expect(save({}, false)).toMatchObject({ ok: false, code: "interview-covered-held" });
    expect(timelineTextFields(true, true, true, false, [], false)).not.toContain("interviewCovered");
    expect(timelineTextFields(false, false, false, false, [], true)).toContain("interviewCovered");
  });

  it("is kept on a family-based timeline finishing in the US whose interview was held, and leaves its day alone", () => {
    expect(save({ interviewOn: "2026-06-01" })).toMatchObject({ ok: true, value: { interviewOn: "2026-06-01", interviewCovered: "both" } });
    expect(kept({ interview: "waived" })).toBeUndefined();
    expect(kept({ interview: undefined })).toBeUndefined();
    // The form hides the tick when the road changes, so an answer from before is let go, never a refusal nobody can clear.
    expect(kept({ category: "eb2", i130FiledOn: undefined })).toBeUndefined();
    expect(kept({ route: "consular", i485FiledOn: undefined })).toBeUndefined();
    expect(save({ interviewCovered: "one" })).toMatchObject({ ok: false });
  });

  it("counts the timelines that say so, a hidden one aside", () => {
    const row = { ...family, interview: "held" as const, interviewCovered: "both" as const, category: "family-ir" as const };
    expect(coveredInterviews([rec(row), rec({ ...row, interviewCovered: undefined }), rec({ ...row, hiddenAt: 1 })])).toBe(1);
  });
});

describe("what people did to move a case", () => {
  it("keeps each with its day and kind, sorted, an exact repeat once", () => {
    const r = validateTimeline(
      { ...base, contacts: [{ on: "2026-08-02", kind: "congressional" }, { on: "2026-07-01", kind: "emma" }, { on: "2026-07-01", kind: "emma" }] },
      TODAY,
    );
    expect(r.ok && r.value.contacts).toEqual([
      { on: "2026-07-01", kind: "emma" },
      { on: "2026-08-02", kind: "congressional" },
    ]);
    expect(CONTACT_KINDS.map((k) => k.id)).toEqual(["service-request", "emma", "call", "congressional", "ombudsman", "expedite"]);
  });

  it("refuses a day that isn't one, a kind that isn't listed, and more than the most kept", () => {
    expect(validateTimeline({ ...base, contacts: [{ on: "tomorrow", kind: "emma" }] }, TODAY)).toMatchObject({ ok: false, code: "contact-date" });
    expect(validateTimeline({ ...base, contacts: [{ on: "2026-07-01", kind: "prayer" }] }, TODAY)).toMatchObject({ ok: false, code: "contact-kind" });
    const many = Array.from({ length: MAX_CONTACTS + 1 }, (_, i) => ({ on: `2026-07-${String(i + 1).padStart(2, "0")}`, kind: "call" }));
    expect(validateTimeline({ ...base, contacts: many }, TODAY)).toMatchObject({ ok: false, code: "contact-many" });
  });

  it("shows on a row as a count and its kinds, never its days", () => {
    const row = toBoardRow(rec({ ...base, contacts: [{ on: "2026-07-01", kind: "emma" }, { on: "2026-08-02", kind: "congressional" }], interview: "waived" }));
    expect(row.contacts).toEqual({ count: 2, kinds: ["emma", "congressional"] });
    expect(row.interview).toBe("waived");
    expect(JSON.stringify(row)).not.toContain("2026-07-01");
    expect(toOfficeRow(rec({ ...base, contacts: [{ on: "2026-07-01", kind: "call" }] })).contacts).toEqual({ count: 1, kinds: ["call"] });
    expect(toBoardRow(rec({ ...base })).contacts).toBeNull();
  });

  it("after each kind: how many got the card and how soon, a median only at the floor", () => {
    const rows = [
      ...Array.from({ length: METRIC_MIN_N }, (_, i) =>
        rec({ ...base, contacts: [{ on: "2026-06-01", kind: "congressional" }], greenCardOn: `2026-07-${String(i + 1).padStart(2, "0")}` }),
      ),
      rec({ ...base, contacts: [{ on: "2026-10-01", kind: "congressional" }] }),
      rec({ ...base, contacts: [{ on: "2026-10-01", kind: "emma" }] }),
    ];
    const out = contactOutcomes(rows, TODAY);
    const cong = out.find((o) => o.kind === "congressional")!;
    expect(cong).toMatchObject({ reported: METRIC_MIN_N + 1, withCard: METRIC_MIN_N, medianToCard: 32, waiting: 0 });
    expect(out.find((o) => o.kind === "emma")).toMatchObject({ reported: 1, withCard: 0, medianToCard: null });
    expect(out.find((o) => o.kind === "ombudsman")).toMatchObject({ reported: 0 });
  });
});

describe("the figures the details feed", () => {
  // The step medians (premium from the day it was asked for, the move to a field office, the card in the mail, each
  // RFE's own times) are the server's summary since Nov 25 2026 (D7): scripts/test_lib_reported_summary.py.
  it("say how many green cards came without an interview, once enough say either way", () => {
    const rows = [
      ...Array.from({ length: 3 }, () => rec({ greenCardOn: "2026-08-01", interview: "waived" })),
      ...Array.from({ length: 2 }, () => rec({ greenCardOn: "2026-08-01", interview: "held" })),
      rec({ greenCardOn: "2026-08-01", interviewOn: "2026-07-01" }),
      rec({ greenCardOn: "2026-08-01" }),
    ];
    expect(interviewShare(rows)).toEqual({ answered: 6, waived: 3 });
  });
});

describe("more than one RFE", () => {
  const first = { rfeForm: "i140", rfeReason: "ability-to-pay", rfeIssuedOn: "2026-06-25", rfeRespondedOn: "2026-08-19", rfeOutcome: "approved" };
  const second = { form: "i485", reason: "medical", issuedOn: "2026-10-26", respondedOn: "2026-10-30", outcome: "approved" };

  it("keeps the first in its own fields and the rest in a list, each checked", async () => {
    const { MAX_MORE_RFES, rfesOf } = await import("./communityTimeline");
    const r = validateTimeline({ ...base, ...first, moreRfes: [second] }, TODAY);
    expect(r.ok && r.value.moreRfes).toEqual([second]);
    expect(rfesOf(rec({ ...(r.ok ? r.value : {}) }))).toEqual([
      { form: "i140", reason: "ability-to-pay", issuedOn: "2026-06-25", respondedOn: "2026-08-19", outcome: "approved" },
      second,
    ]);
    expect(validateTimeline({ ...base, ...first, moreRfes: [{ ...second, form: undefined }] }, TODAY)).toMatchObject({ ok: false, code: "rfe-form" });
    expect(validateTimeline({ ...base, ...first, moreRfes: [{ ...second, respondedOn: "2026-10-01" }] }, TODAY)).toMatchObject({ ok: false, code: "rfe-order" });
    expect(validateTimeline({ ...base, ...first, moreRfes: [{ ...second, reason: "vibes" }] }, TODAY)).toMatchObject({ ok: false, code: "choice" });
    const many = Array.from({ length: MAX_MORE_RFES + 1 }, () => second);
    expect(validateTimeline({ ...base, ...first, moreRfes: many }, TODAY)).toMatchObject({ ok: false, code: "rfe-many" });
  });

  it("counts every RFE in the summary and the row", async () => {
    const { summarizeRfes } = await import("./communityTimeline");
    const one = rec({ ...base, ...(first as Partial<TimelineRecord>), moreRfes: [second as never], i140ApprovedOn: "2026-08-25", greenCardOn: "2026-11-17" });
    const s = summarizeRfes([one]);
    expect(s.total).toBe(2);
    expect(s.byForm.map((f) => [f.id, f.count])).toEqual([["i140", 1], ["i485", 1]]);
    const row = toBoardRow(one);
    expect(row.rfes.map((x) => x.form)).toEqual(["i140", "i485"]);
    expect(row.rfe).toMatchObject({ form: "i140" });
    expect(toOfficeRow(one, undefined, undefined, true).rfe).toEqual({ outcome: "approved", issuedDay: 294, answeredDay: 298 });
  });

  it("says a notice of intent to deny on its row, and never counts it as an RFE", async () => {
    const { summarizeRfes } = await import("./communityTimeline");
    const noid = { ...first, rfeNotice: "noid", moreRfes: [{ ...second, notice: "rfe" }] };
    const kept = validateTimeline({ ...base, ...noid }, TODAY);
    expect(kept).toMatchObject({ ok: true, value: { rfeNotice: "noid", moreRfes: [{ notice: "rfe", form: "i485" }] } });
    const r = rec({ ...(kept as { value: Partial<TimelineRecord> }).value });
    const s = summarizeRfes([r], Array.from({ length: 7 }, () => r));
    expect([s.total, s.byForm.map((f) => [f.id, f.count])]).toEqual([6, [["i485", 6]]]);
    expect(toBoardRow(r).rfes.map((e) => e.notice)).toEqual(["noid", "rfe"]);
    expect(toBoardRow(r, false, false, undefined, undefined, undefined, undefined, false).rfes.map((e) => e.notice)).toEqual([undefined, undefined]);
    expect(toOfficeRow(rec({ ...base, moreRfes: undefined, rfeForm: "i485", rfeNotice: "noid" })).rfe).toMatchObject({ notice: "noid" });
    expect(toOfficeRow(rec({ ...base, rfeForm: "i485", rfeNotice: "noid" }), undefined, undefined, true, false).rfe).not.toHaveProperty("notice");
  });

  it("refuses a kind of notice it doesn't record, one with no form, and any while the switch is off", () => {
    const check = (over: object, open = true) => validateTimeline({ ...base, ...over }, TODAY, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, open);
    expect(check({ ...first, rfeNotice: "warning" })).toMatchObject({ ok: false, code: "choice", field: "rfeNotice" });
    expect(check({ rfeNotice: "noid" })).toMatchObject({ ok: false, code: "rfe-form" });
    // The first of the rest becomes the first, with its kind.
    expect(check({ moreRfes: [{ ...second, notice: "noid" }] })).toMatchObject({ ok: true, value: { rfeForm: "i485", rfeNotice: "noid" } });
    for (const said of [{ ...first, rfeNotice: "rfe" }, { ...first, moreRfes: [{ ...second, notice: "noid" }] }]) expect(check(said, false)).toMatchObject({ ok: false, code: "notice-held" });
    expect(check({ ...first, moreRfes: [{ ...second, notice: null }] }, false).ok).toBe(true);
  });
});
