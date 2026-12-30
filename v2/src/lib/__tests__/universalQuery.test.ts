import { describe, expect, it } from "vitest";

import { monthCases } from "@/lib/search/presets";
import { EMPTY_QUERY, searchToParams } from "@/lib/search/query";
import { DAY_PAGES_FROM, MONTH_PAGES_FROM, readQuery } from "@/lib/universalQuery";

/** The header's one box: whatever a person has, read as what it is, and where it goes. */
const TODAY = "2026-12-01";

describe("readQuery", () => {
  it("sends a DOL case number straight to its record, dashes or not", () => {
    expect(readQuery("G-100-26045-123456", TODAY)).toEqual({
      kind: "case",
      value: "G-100-26045-123456",
      href: "/perm-case-status?case=G-100-26045-123456",
    });
    expect(readQuery("  g10026045123456 ", TODAY).kind).toBe("case");
    expect(readQuery("P-100-26045-123456", TODAY).href).toBe("/perm-case-status?case=P-100-26045-123456");
  });

  it("sends a USCIS receipt to the receipt lookup", () => {
    expect(readQuery("IOE0000000012", TODAY)).toEqual({
      kind: "receipt",
      value: "IOE0000000012",
      href: "/uscis-case-status?receipt=IOE0000000012",
    });
    expect(readQuery("eac 35 123 45678", TODAY).kind).toBe("receipt");
  });

  it("reads a month however it's written, and sends it to that filing month's page", () => {
    for (const typed of ["2026-04", "April 2026", "april 2026", "Apr 2026", "Apr. 2026", "April, 2026", "4/2026", "04/2026", "2026/04"]) {
      expect(readQuery(typed, TODAY), typed).toEqual({ kind: "month", value: "2026-04", href: "/perm-queue/2026-04" });
    }
  });

  it("reads a day however it's written, and sends it to the cases filed that day", () => {
    for (const typed of ["2026-04-15", "April 15, 2026", "april 15 2026", "Apr 15 2026", "15 April 2026", "4/15/2026", "04/15/2026", "2026/04/15"]) {
      expect(readQuery(typed, TODAY), typed).toEqual({ kind: "date", value: "2026-04-15", href: "/perm-queue/2026-04/15" });
    }
  });

  it("still names a month or a day the pages can't show, without a page to send it to", () => {
    // A month after this one has no filings yet, and one before PERM never had any.
    expect(readQuery("March 2027", TODAY)).toEqual({ kind: "month", value: "2027-03", href: null });
    expect(readQuery("2004-05", TODAY)).toEqual({ kind: "month", value: "2004-05", href: null });
    // A month before the live record has no page: it opens as the search of its cases, at the address the search writes.
    expect(readQuery("2019-05", TODAY).href).toBe(`/case-search?${searchToParams({ ...EMPTY_QUERY, ...monthCases("2019-05").scope })}`);
    expect(readQuery(MONTH_PAGES_FROM, TODAY).href).toBe(`/perm-queue/${MONTH_PAGES_FROM}`);
    // A day not yet come, and a day before PERM began.
    expect(readQuery("2026-12-25", TODAY)).toEqual({ kind: "date", value: "2026-12-25", href: null });
    expect(readQuery("2004-06-01", TODAY).href).toBeNull();
    expect(readQuery("March 16, 2015", TODAY).href).toBe("/perm-queue/2015-03/16");
    expect(readQuery(DAY_PAGES_FROM, TODAY).href).toBe("/perm-queue/2005-03/28");
  });

  it("refuses a date that isn't on the calendar, and reads it as words", () => {
    expect(readQuery("2026-02-30", TODAY).kind).toBe("words");
    expect(readQuery("13/2026", TODAY).kind).toBe("words");
    expect(readQuery("February 30, 2026", TODAY).kind).toBe("words");
  });

  it("sends anything else to the search of every case", () => {
    expect(readQuery("Microsoft", TODAY)).toEqual({ kind: "words", value: "Microsoft", href: "/case-search?q=Microsoft" });
    expect(readQuery("software engineer", TODAY).href).toBe("/case-search?q=software%20engineer");
    // A word that holds a month's name is still words.
    expect(readQuery("April Health Inc", TODAY).kind).toBe("words");
  });

  it("says nothing for an empty box", () => {
    expect(readQuery("   ", TODAY)).toEqual({ kind: "empty", value: "", href: null });
  });
});
