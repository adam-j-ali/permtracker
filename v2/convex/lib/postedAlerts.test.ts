/**
 * The posted time follow's rules, pure: what a follow may name, the figures it hears about (the page's own bars), and
 * the words its email says them in.
 */
import { describe, expect, it } from "vitest";

import { FORM_PAGES } from "../../src/lib/uscisForms";
import { figureWords, followTarget, followWords, formsCovered, pagesListing, parsePostedUpdate, postedNews, readingsOf, type PostedRowIn } from "./postedAlerts";

const row = (form: string, subtype: string, office: string, posted: number | null, postedText: string | null = null): PostedRowIn => ({
  form,
  subtype,
  office,
  posted,
  postedText,
  label: `${form} ${subtype}`,
  officeLabel: null,
});

describe("what a follow may name", () => {
  it("is a form with its own page, or a field office's I-485 time", () => {
    expect(followTarget("I-485", undefined)).toEqual({ form: "I-485" });
    expect(followTarget("I-485", "HOU")).toEqual({ form: "I-485", office: "HOU" });
    // A center posts no field office time, and an office's follow is the I-485's.
    expect(followTarget("I-485", "NBC")).toBeNull();
    expect(followTarget("I-765", "HOU")).toBeNull();
    expect(followTarget("N-400", "HOU")).toEqual({ form: "N-400", office: "HOU" });
    expect(followTarget("N-400", "NBC")).toBeNull();
    expect(followTarget("constructor", "HOU")).toBeNull();
    expect(followWords({ form: "N-400", office: "HOU" })).toBe("N-400s at the Houston field office");
    expect(followWords({ form: "I-485", office: "HOU" })).toBe("family-based I-485s at the Houston field office");
    expect(followTarget("I-999", undefined)).toBeNull();
  });

  it("hears about a supplement its page lists beside its own code", () => {
    const listing = FORM_PAGES.find((p) => (p.alsoPosted ?? []).length > 0)!;
    const supplement = listing.alsoPosted![0]!;
    expect(formsCovered(listing.form)).toEqual([listing.form, ...listing.alsoPosted!]);
    expect(pagesListing(supplement)).toContain(listing.form);
  });
});

describe("the figures a follow hears about", () => {
  it("are each category across its offices, as the page's bars print it, and each office's own I-485 row", () => {
    const got = readingsOf([
      row("I-485", "131A-FAM", "HOU", 14, "14 Months"),
      row("I-485", "131A-FAM", "DAL", 8),
      row("N-400", "160A", "HOU", 7),
      row("N-400", "160B", "HOU", 3),
      row("I-485", "131A", "FOD", 9.5),
      row("I-765", "C26", "NBC", null, "See notes"),
      row("I-131", "AP", "SCD", 0.46, "2 Weeks"),
    ]);
    const category = (form: string, subtype: string) => got.find((r) => r.form === form && r.subtype === subtype && r.office === undefined);
    expect(category("I-485", "131A-FAM")).toMatchObject({ low: 8, high: 14, offices: 2 });
    expect(category("I-485", "131A-FAM")!.text).toBeUndefined();
    expect(category("I-485", "131A")).toMatchObject({ low: 9.5, high: 9.5, offices: 1, text: "9.5 months" });
    // A note in place of a figure is never a figure, so it can never read as a change.
    expect(category("I-765", "C26")).toBeUndefined();
    expect(got.filter((r) => r.office !== undefined).map((r) => [r.form, r.office, r.low])).toEqual([["I-485", "HOU", 14], ["I-485", "DAL", 8], ["N-400", "HOU", 7]]);
    expect(figureWords(category("I-131", "AP")!)).toBe("2 weeks");
    expect(figureWords(category("I-485", "131A-FAM")!)).toBe("8 to 14 months");
  });

  it("are refused whole when the body isn't a posting", () => {
    expect(parsePostedUpdate({ published: "2026-12-15", rows: [row("I-485", "131A", "FOD", 9)] })?.readings).toHaveLength(1);
    expect(parsePostedUpdate({ published: "Dec 15", rows: [row("I-485", "131A", "FOD", 9)] })).toBeNull();
    expect(parsePostedUpdate({ published: "2026-12-15", rows: [{ form: "<b>", subtype: "x", office: "y", posted: 1 }] })).toBeNull();
    expect(parsePostedUpdate({ published: "2026-12-15", rows: "x" })).toBeNull();
  });
});

describe("the email's words", () => {
  const change = { form: "I-485", subtype: "131A", label: "Employment-based adjustment applications", low: 10, high: 10, offices: 1, wasLow: 9.5, wasHigh: 9.5, changedOn: "2027-01-14" };

  it("name the posting, the figure before it and where each is from", () => {
    const one = postedNews([{ target: { form: "I-485" }, changes: [{ ...change, wasPublished: "2026-12-15" }], stop: "STOP" }], "PREFS", "LEGAL");
    expect(one.subject).toBe("USCIS posted a new time for the I-485");
    expect(one.text).toContain("USCIS posted new processing times on January 14, 2027. Each figure before is from its December 15, 2026 posting.");
    expect(one.text).toContain("- Employment-based adjustment applications: 10 months, up from 9.5 months.");
    expect(one.text).toContain("Stop emails about the I-485: STOP");
    expect(one.text).toContain("All your email settings: PREFS");

    // Figures from different earlier postings each say theirs.
    const two = postedNews(
      [
        { target: { form: "I-485" }, changes: [{ ...change, wasPublished: "2026-12-15" }], stop: "A" },
        { target: { form: "I-485", office: "HOU" }, changes: [{ ...change, subtype: "131A-FAM", low: 14, high: 14, wasLow: 12.5, wasHigh: 12.5, wasPublished: "2026-11-14" }], stop: "B" },
      ],
      "PREFS",
      "LEGAL",
    );
    expect(two.subject).toBe("USCIS posted new processing times you follow");
    expect(two.text).toContain("- 14 months, up from 12.5 months in USCIS's November 14, 2026 posting.");
  });
});
