/**
 * A step's link never says USCIS posts a time it doesn't. Held against the forms with a time in the stored posted-times
 * list (`uscis_posted_times`), read from USCIS's Dec 15, 2026 posting.
 */
import { describe, expect, it } from "vitest";
import { STEP_FORM, formPageWords, postedFormOf } from "../firmRoadFigures";
import { FORM_PAGES } from "../uscisForms";

const POSTED = new Set(
  ("I-102,I-129,I-129CW,I-129F,I-130,I-131,I-140,I-212,I-360,I-407,I-485,I-526,I-526(L),I-526E,I-539,I-600,I-600A,I-600A3,I-601," +
    "I-601A,I-612,I-751,I-765,I-765V,I-800,I-800A,I-800A3,I-817,I-821,I-821D,I-824,I-829,I-90,I-914,I-918,I-929,I-956,I-956F," +
    "N-400,N-565,N-600,N-600K").split(","),
);

describe("the link beside a step USCIS decides", () => {
  it.each([...new Set(Object.values(STEP_FORM))])("for the %s claims a posted time only when USCIS posts one", (form) => {
    expect(FORM_PAGES.map((p) => p.form)).toContain(form);
    expect(/How long USCIS says/.test(formPageWords(form!))).toBe(POSTED.has(form!));
  });

  it("says what the asylum page holds", () => {
    expect(postedFormOf({ key: "asylum", state: "now" })).toEqual({
      words: "Asylum office decisions and what's waiting",
      href: "/uscis-processing-times/i-589",
    });
  });
});
