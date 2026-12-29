/**
 * The wait figures of a case on another USCIS form: what's held for that form, and no day where nothing is.
 */
import { describe, expect, it } from "vitest";

import { OTHER_FORMS, otherPostedSubtypes } from "@convex/lib/otherForm";
import { otherFormNumber } from "@convex/lib/perm/greenCard";

import { bestWindow, stepEstimates, type EstimateCaseDates } from "../caseStepEstimates";
import { buildStepFigures } from "../caseStepFigures";
import { stepFiguresQuery, stepFiguresRequestOf } from "../stepFiguresRequest";
import { O_POSTED } from "../o1Posted";
import type { UscisPosted } from "../uscisPosted";
import { E_PAGE_DEF, L1_PAGE, P_PAGE_DEF, R_PAGE_DEF, TN_PAGE_DEF } from "../visaClasses";

const TODAY = "2026-12-29";
/** The rows USCIS posted on December 15 2026 for these forms (subtype and months), one office each but where two. */
const ROWS: Record<string, [string, number][]> = {
  "I-90": [["140A", 6.5], ["140B", 10]],
  "I-129": [["137-E", 21.5], ["137-E3", 5.5], ["137-H1B1", 16], ["137-H1B2", 6], ["137-H1B3", 12], ["137-H3", 20.5], ["137-L", 5], ["137-O", 17], ["137-P", 13.5], ["137-R", 10.5], ["137-TN", 5.5]],
  "I-129F": [["134A-K", 14]],
  "I-131": [["141A-RT", 16.5], ["141B-OTH", 16]],
  "I-526E": [["526IP", 36.5]],
  "I-539": [["139A-B", 9], ["139A-FMJ", 9], ["139A-H", 10.5], ["139A-L", 15], ["139A-OTH", 15], ["139AC-H", 8], ["139B-B", 9], ["139B-FMJ", 7], ["139B-H", 11.5], ["139B-L", 10], ["139B-OTH", 13.5], ["139BC-H", 6], ["139C", 17]],
  "I-601": [["144AB", 23.5], ["144AB", 42.5]],
  "I-601A": [["144AC", 29.5]],
  "I-824": [["153", 7], ["153", 18]],
  "I-829": [["148C", 27]],
  "N-565": [["165", 8.5]],
  "N-600": [["161A", 3], ["161A", 30]],
  "N-600K": [["161B", 0.5], ["161B", 79.5]],
};
const posted = {
  published: "2026-12-15",
  newest: Object.entries(ROWS).flatMap(([form, rows]) => rows.map(([subtype, months], n) => ({ form, subtype, office: `O${n}`, officeLabel: "Service Center Operations", posted: months }))),
} as unknown as UscisPosted;
const figures = (from: UscisPosted | null, id = "i129", visa: string | null = "l1a") =>
  buildStepFigures({ posted: from, sample: null, summary: null, today: TODAY, basis: null, other: { id, form: otherFormNumber(id)!, visa, reports: null } });
const filed: EstimateCaseDates = { caseBasis: "other", otherForm: "i129", otherClass: "l1a", otherFilingDate: "2026-03-02" };

/** Each form, and each visa class it names, and the months its own rows give: null where no day may be said. */
const OWN: [string, string | null, [number, number] | null][] = [
  ["i90", null, [6.5, 10]],
  ["i129", null, null], ["i129", "h1b", [6, 16]], ["i129", "h1b1", null], ["i129", "e12", [21.5, 21.5]], ["i129", "e3", [5.5, 5.5]],
  ["i129", "l1a", [5, 5]], ["i129", "l1b", [5, 5]], ["i129", "o1", [17, 17]], ["i129", "p", [13.5, 13.5]], ["i129", "r1", [10.5, 10.5]], ["i129", "tn", [5.5, 5.5]], ["i129", "h3", [20.5, 20.5]],
  ["i129f", null, [14, 14]], ["i131", null, [16, 16.5]], ["i290b", null, null], ["i526e", null, [36.5, 36.5]],
  ["i539", null, null], ["i539", "h4", [6, 11.5]], ["i539", "l2", [10, 15]], ["i539", "student", [7, 9]], ["i539", "visitor", [9, 9]], ["i539", "other", [13.5, 15]],
  ["i601", null, [23.5, 42.5]], ["i601a", null, [29.5, 29.5]], ["i730", null, null], ["i824", null, [7, 18]], ["i829", null, [27, 27]],
  ["n336", null, null], ["n565", null, [8.5, 8.5]], ["n600", null, [3, 30]], ["n600k", null, [0.5, 79.5]],
];

describe("a case on another form", () => {
  it("asks for its own form's figures, and only a case of that kind does", () => {
    expect(stepFiguresQuery(undefined, "other", { otherForm: "i129", otherClass: "h1b" })).toEqual({ basis: "other", form: "i129", class: "h1b" });
    expect(stepFiguresQuery(undefined, "employment", { otherForm: "i129" })).toEqual({ basis: "employment" });
    expect(stepFiguresRequestOf({ caseBasis: "other", otherForm: "i90" }).other).toEqual({ id: "i90", form: "I-90", visa: null });
    expect(stepFiguresRequestOf({ caseBasis: "other", otherForm: "i999" }).other).toBeNull();
  });

  it("takes the rows of its own form and visa class, never another kind's", () => {
    expect([...new Set(OWN.map(([id]) => id))]).toEqual(OTHER_FORMS.map((f) => f.id));
    for (const [id, visa, months] of OWN) {
      const got = figures(posted, id, visa).other;
      expect([id, visa, got ? [got.min, got.max] : null]).toEqual([id, visa, months]);
    }
  });

  it("is dated from that time", () => {
    expect(bestWindow("other", figures(posted), filed, TODAY)).toMatchObject({ basis: "posted", to: "2026-08-01" });
  });

  it("says USCIS posts no time for a kind with no row, and gives no day", () => {
    const f = figures(posted, "i129", "h1b1");
    expect(bestWindow("other", f, filed, TODAY)).toBeNull();
    expect(stepEstimates("other", f, filed)[0]!.note).toBe("USCIS posts no time for this kind.");
  });

  it("asks for the visa class where none is saved, never says USCIS posts no time", () => {
    for (const otherForm of ["i129", "i539"]) {
      const c: EstimateCaseDates = { ...filed, otherForm, otherClass: undefined };
      expect(stepEstimates("other", figures(posted, otherForm, null), c)[0]!.note).toBe("Add the visa class to see the time USCIS posts.");
    }
  });

  it("reads the same rows as a visa class's own page", () => {
    const pages: [typeof L1_PAGE, string, string[]][] = [
      [L1_PAGE, "i129", ["l1a", "l1b"]], [E_PAGE_DEF, "i129", ["e12", "e3"]], [TN_PAGE_DEF, "i129", ["tn"]], [P_PAGE_DEF, "i129", ["p"]], [R_PAGE_DEF, "i129", ["r1"]],
    ];
    for (const [page, id, classes] of pages) {
      const own = classes.flatMap((c) => otherPostedSubtypes(id, c));
      for (const r of page.rows) if (r.posted.form === "I-129") expect(own).toContain(r.posted.subtype);
    }
    expect(otherPostedSubtypes("i129", "o1")).toEqual([O_POSTED.subtype]);
  });

  it("gets no day where there's no figure, and says so", () => {
    const f = figures(null);
    expect(bestWindow("other", f, filed, TODAY)).toBeNull();
    for (const e of stepEstimates("other", f, filed).slice(1)) expect(e.note).toBe("We have no figure for this form yet.");
  });

  it("says a figure couldn't be read, not that there's none, when the read failed", () => {
    const f = { ...figures(null), unreadable: ["posted" as const] };
    expect(stepEstimates("other", f, filed)[0]!.note).toContain("can't be read just now");
  });
});
