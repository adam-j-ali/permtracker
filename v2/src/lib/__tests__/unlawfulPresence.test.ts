import { describe, expect, it } from "vitest";

import { PRESENCE_STOPS, unlawfulPresence, type PresenceInput } from "../unlawfulPresence";

const TODAY = "2026-12-26";
const ask = (input: Partial<PresenceInput>) => unlawfulPresence({ cameIn: "dated", from: "2025-03-01", left: null, stops: [], today: TODAY, ...input });

/** Each case is a worked example in the Field Manual (AFM 40.9.2) or the Policy Manual (8 USCIS-PM O.5), with its dates. */
describe("the sources' own examples", () => {
  it("starts the day after an I-94 or a parole ends (AFM: ends January 1, 2007, first day January 2)", () => {
    expect(ask({ from: "2007-01-01", left: "2007-01-01" })).toMatchObject({ kind: "none", days: 0 });
    expect(ask({ from: "2007-01-01", left: "2007-01-02" })).toMatchObject({ kind: "none", days: 1 });
  });

  it("counts April 2 to May 1, 2007 as 30 days (AFM, after a denial on April 1)", () => {
    expect(ask({ from: "2007-04-01", left: "2007-05-01" })).toMatchObject({ kind: "none", days: 30 });
  });

  it("bars neither of two short stays on its own (AFM: April to September 2004, October 2006 to January 2007)", () => {
    expect(ask({ cameIn: "uninspected", from: "2004-04-01", left: "2004-09-01" })?.kind).toBe("none");
    expect(ask({ cameIn: "uninspected", from: "2006-10-15", left: "2007-01-01" })?.kind).toBe("none");
  });

  it("gives no date for two stays that add up to more than a year (AFM, the permanent bar)", () => {
    expect(ask({ cameIn: "uninspected", from: "2005-01-01", left: "2005-11-01" })).toMatchObject({ kind: "bar", years: 3 });
    expect(ask({ cameIn: "uninspected", from: "2005-01-01", left: "2005-11-01", stops: ["earlier"] })?.kind).toBe("attorney");
  });

  it("reads March 1, 2025 to April 2026 as more than a year, 10 years from leaving (PM example, leaving from August 14, 2026)", () => {
    expect(ask({ left: "2026-08-14" })).toMatchObject({ kind: "bar", years: 10, through: "2036-08-14", over: false });
  });

  it("gives no date for that example's trip on advance parole before August 14, 2026", () => {
    expect(ask({ left: "2026-08-01", stops: ["parole"] })?.kind).toBe("attorney");
  });

  it("gives no date for D/S, whatever else is entered (AFM example 3)", () => {
    expect(ask({ cameIn: "ds", from: "", left: "2026-08-14" })?.kind).toBe("attorney");
  });
});

describe("the lines", () => {
  // First day January 1, 2025: day 180 is June 29, day 181 June 30, and a year is up on December 31 or January 1.
  const from = "2024-12-31";

  it("says nothing within two days of 180 days or of one year", () => {
    expect(ask({ from, left: "2025-06-27" })).toMatchObject({ kind: "none", days: 178, passes180: "2025-06-30" });
    for (const left of ["2025-06-28", "2025-06-29", "2025-06-30", "2025-07-02"]) expect(ask({ from, left }), left).toMatchObject({ kind: "close", line: "180 days" });
    expect(ask({ from, left: "2025-07-03" })).toMatchObject({ kind: "bar", years: 3, through: "2028-07-03" });
    expect(ask({ from, left: "2025-12-29" })).toMatchObject({ kind: "bar", years: 3, oneYear: "2026-01-01" });
    for (const left of ["2025-12-30", "2025-12-31", "2026-01-01", "2026-01-03"]) expect(ask({ from, left }), left).toMatchObject({ kind: "close", line: "one year" });
    expect(ask({ from, left: "2026-01-04" })).toMatchObject({ kind: "bar", years: 10, through: "2036-01-04" });
  });

  it("is over once more than the 3 years have passed, and not on the day itself", () => {
    expect(ask({ from: "2023-01-01", left: "2023-12-26" })).toMatchObject({ years: 3, through: TODAY, over: false });
    expect(ask({ from: "2023-01-01", left: "2023-12-25" })).toMatchObject({ years: 3, over: true });
  });

  it("takes the later reading for someone who left on a February 29", () => {
    expect(ask({ from: "2023-06-01", left: "2024-02-29" })).toMatchObject({ years: 3, through: "2027-03-01" });
  });

  it("starts nothing for someone still here: no end date until they leave", () => {
    expect(ask({ from: "2026-05-01" })).toMatchObject({ kind: "bar", years: 3, through: null, over: false, oneYear: "2027-05-02" });
    expect(ask({ from: "2027-03-01" })).toMatchObject({ kind: "none", days: 0, passes180: "2027-08-29" });
  });

  it("counts from April 1, 1997 at the earliest", () => {
    expect(ask({ cameIn: "uninspected", from: "1995-01-01", left: "1997-03-31" })).toMatchObject({ kind: "none", days: 0 });
    expect(ask({ cameIn: "uninspected", from: "1995-01-01", left: "1997-04-10" })).toMatchObject({ kind: "none", days: 10 });
  });

  it("ends in an attorney, with no date, for every item on the list", () => {
    for (const { key } of PRESENCE_STOPS) expect(ask({ left: "2026-08-14", stops: [key] })?.kind, key).toBe("attorney");
  });

  it("waits for the dates, and says which can't be right", () => {
    expect(ask({ from: "" })).toBeNull();
    expect(ask({ left: "" })).toBeNull();
    expect(ask({ left: "2027-01-01" })?.kind).toBe("error");
    expect(ask({ cameIn: "uninspected", left: "2025-02-01" })?.kind).toBe("error");
  });
});
