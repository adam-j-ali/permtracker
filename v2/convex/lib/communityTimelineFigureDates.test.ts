import { describe, expect, it } from "vitest";

import { DENIED_DATES_OPEN, FIGURE_DATES, I130_INTERVIEW_OPEN, deniedIn, figureDates, figureDatesFor, timelineTextFields, validateTimeline, workDetailsRow, type TimelineInput } from "./communityTimeline";

const TODAY = "2026-12-24";
const save = (input: TimelineInput, open = figureDates(true, true)) =>
  validateTimeline(input, TODAY, undefined, undefined, undefined, undefined, undefined, undefined, open);

describe("a denial and an I-130's interview on a shared timeline", () => {
  it("each waits for its own switch", () => {
    expect([DENIED_DATES_OPEN, I130_INTERVIEW_OPEN]).toEqual([false, false]);
    expect(figureDates(true, false).map((f) => f.id)).toEqual(["i140DeniedOn", "i485DeniedOn"]);
    expect(figureDates(false, true).map((f) => f.id)).toEqual(["i130InterviewOn"]);
    for (const f of FIGURE_DATES) {
      expect(timelineTextFields()).not.toContain(f.id);
      expect(save({ i485FiledOn: "2025-01-02", [f.id]: "2026-01-02" }, [])).toMatchObject({ ok: false, code: "figure-date-held", field: f.id });
      expect(save({ i485FiledOn: "2025-01-02", [f.id]: null }, [])).toMatchObject({ ok: true });
    }
  });

  it("asks each road for its own", () => {
    const ids = (route: string, basis: "employment" | "family") => figureDatesFor(route, basis, FIGURE_DATES).map((f) => f.id);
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
