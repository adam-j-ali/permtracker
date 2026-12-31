import { describe, expect, it } from "vitest";

import { numberQuestions } from "../updateQuestions";
import { afterWords, moreJustBefore, nextWords, parseUpdateFigures, parseUpdatesAsk, spanWords, updatesKey, updatesQuery } from "../updateFigures";

/** The shape update_view stores (scripts/lib_reported_summary.py), with figures that are made up. */
const STORED = {
  asOf: "2026-12-30",
  floor: 5,
  people: 120,
  updates: 340,
  silent: 250,
  perPerson: { n: 120, p25: 1, median: 2, p75: 4 },
  untilApproval: { n: 40, p25: 1, median: 3, p75: 5 },
  first: null,
  gap: { n: 210, p25: 6, median: 14, p75: 29 },
  days: [{ day: "2026-12-29", people: 2 }],
  byMonth: [{ month: 1, of: 100, had: 30 }],
  next: [{ step: "approved", n: 60, median: 18, in14: 0.11, in30: null }],
  stages: [{ stage: "biometrics", updates: 90 }],
  before: { people: 40, days: 14, updates: [5, 6, 7, 8, 9, 30] },
  after: { days: 30, of: 300, share: 0.17 },
};

describe("account update figures", () => {
  it("reads a stored group, keeping a figure the build left out as null", () => {
    expect(parseUpdateFigures(JSON.stringify(STORED))).toEqual(STORED);
    expect(parseUpdateFigures(JSON.stringify({ ...STORED, before: null, after: undefined, next: [] }))).toMatchObject({ before: null, after: null, next: [] });
  });

  it("is null when nothing is stored or the body isn't a group", () => {
    expect(parseUpdateFigures(null)).toBeNull();
    expect(parseUpdateFigures("{}")).toBeNull();
  });

  it("names each group's key as the build does", () => {
    expect(updatesKey("all")).toBe("updates:all");
    expect(updatesKey({ form: "I-485" })).toBe("updates:form:I-485");
    expect(updatesKey({ code: "silent" })).toBe("updates:code:silent");
    expect(updatesKey({ category: "eb2-niw" })).toBe("updates:category:eb2-niw");
    expect(updatesKey({ country: "India" })).toBe("updates:country:India");
    expect(updatesKey({ center: "NSC" })).toBe("updates:center:NSC");
    expect(updatesKey({ office: "SFV" })).toBe("updates:office:SFV");
    expect(updatesKey({ office: "SFV", category: "eb2" })).toBe("updates:office-category:SFV:eb2");
  });
});

describe("what the figures say", () => {
  const ask = (query: string) => parseUpdatesAsk(new URLSearchParams(query));

  it("reads one group from an address, an office keeping its category, and refuses a value that isn't one", () => {
    expect(ask("")).toBe("all");
    expect(ask("kind=silent&country=India")).toEqual({ country: "India" });
    expect(ask("office=SFV&category=eb2&form=I-485")).toEqual({ office: "SFV", category: "eb2" });
    expect(ask("office=SFV%27")).toBeNull();
    for (const q of ["", "kind=FTA0", "form=I-140", "office=SFV&category=eb2-niw", "country=Rest+of+the+world"]) {
      expect(updatesQuery(ask(q)!)).toBe(new URLSearchParams(q).toString());
    }
  });

  it("names a span of days before an approval, the last one ending the day before it", () => {
    expect(spanWords(5, 6, 14)).toBe("1 to 14 days before");
    expect(spanWords(0, 6, 14)).toBe("71 to 84 days before");
  });

  it("says updates came more often just before an approval only when the newest span is the biggest", () => {
    expect(moreJustBefore({ people: 9, days: 14, updates: [5, 6, 9] })).toBe(true);
    expect(moreJustBefore({ people: 9, days: 14, updates: [5, 9, 9] })).toBe(false);
  });

  it("puts a share as whole in 100 and leaves out one that can't be counted", () => {
    expect(nextWords({ step: "approved", n: 60, median: 18, in14: 0.116, in30: null })).toBe("Middle wait 18 days · 12 in 100 within 14 days");
    expect(nextWords({ step: "interview", n: 34, median: null, in14: 0.001, in30: 0 })).toBe("fewer than 1 in 100 within 14 days · 0 in 100 within 30 days");
    expect(afterWords({ days: 30, of: 300, share: 0.1719 })).toBe("About 17 in 100 updates were followed by an approval within 30 days.");
  });
});

describe("the number questions", () => {
  const figures = parseUpdateFigures(JSON.stringify(STORED))!;

  it("asks only what a figure answers, naming its count and day", () => {
    expect(numberQuestions({ i485: null, silent: null, fta0: null })).toEqual([]);
    const asked = numberQuestions({ i485: figures, silent: figures, fta0: figures });
    expect(asked.map((n) => n.id)).toEqual(["before-approval", "how-often", "after-fta0-approval"]);
    expect(asked[0]!.a).toContain("40 people approved, counted December 30, 2026");
  });
});
