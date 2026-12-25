import { describe, expect, it } from "vitest";

import { courtAddress, courtTitle, outcomeRows, waitRows, shownCourts, type EoirCourt, type EoirDoc } from "../eoirCourts";

const court = (code: string, name: string, pending: number, done = 10): EoirCourt => ({
  code,
  name,
  city: name.split(",")[0] ?? "",
  state: "",
  pending,
  received_by_fy: { "2026": 5 },
  completed_by_fy: { "2026": done },
  median_days: 400,
  outcomes: { removal: 6, protection: 1, relief: 1, voluntary_departure: 1, terminated: 1, other: 0 },
  in_absentia: 0.4,
  represented_share: 0.5,
  asylum: { decided: 10, granted: 2 },
});

const doc = (courts: EoirCourt[]): EoirDoc => ({
  as_of: "2026-11-01",
  source: { page: "https://www.justice.gov/eoir/foia-library-0", url: "", bytes: 0, last_modified: "", folder: "" },
  fy: 2026,
  national: {
    pending: 100,
    received_by_fy: { "2026": 50 },
    completed_by_fy: { "2026": 40 },
    median_days: 795,
    decisions: 10,
    outcomes: { removal: 6, protection: 1, relief: 1, voluntary_departure: 1, terminated: 1, other: 0 },
    in_absentia: 0.467,
    represented_share: 0.563,
    asylum: { decided: 100, granted: 7 },
  },
  courts,
});

describe("courtTitle", () => {
  it("writes EOIR's capitals as a name, keeping a state's two letters", () => {
    expect(courtTitle("MIAMI, FLORIDA")).toBe("Miami, Florida");
    expect(courtTitle("BATAVIA, NY")).toBe("Batavia, NY");
    expect(courtTitle("500 JEFFERSON STREET IMMIGRATION COURT")).toBe("500 Jefferson Street Immigration Court");
    expect(courtTitle("ATLANTA DETAINED LOCATION")).toBe("Atlanta Detained Location");
    expect(courtTitle("EL PASO, TEXAS")).toBe("El Paso, Texas");
    expect(courtTitle("ELOY BUREAU OF PRISONS FACILITY")).toBe("Eloy Bureau of Prisons Facility");
    expect(courtTitle("DHS/ICE-ENFORCEMENT REMOVAL OFFICE")).toBe("DHS/ICE-Enforcement Removal Office");
    expect(courtTitle("LASALLE DETENTION FACILITY")).toBe("LaSalle Detention Facility");
  });

  it("writes an address with its ordinals small, its compass points whole and no made-up ZIP+4", () => {
    const at = (street: string, city: string, state: string, zip: string) => courtAddress({ street, city, state, zip });
    expect(at("7619 LITTLE RIVER TPK., 4TH FL", "ANNANDALE", "VA", "22003-0")).toBe("7619 Little River Tpk., 4th Fl, Annandale, VA 22003");
    expect(at("1220 SW 3RD AVENUE, SUITE 500", "PORTLAND", "OR", "97204-0")).toBe("1220 SW 3rd Avenue, Suite 500, Portland, OR 97204");
    expect(at("1900 E. WHATLEY RD. POBOX 750", "OAKDALE", "LA", "71463-0")).toBe("1900 E. Whatley Rd. PO Box 750, Oakdale, LA 71463");
    expect(at("26 McGREGOR RANGE RD - DOOR 1", "OTERO", "NM", "88081")).toBe("26 McGregor Range Rd - Door 1, Otero, NM 88081");
    expect(at("100 MONTGOMERY ST., SUITE 800", "SAN FRANCISCO", "CA", "94104-1234")).toBe("100 Montgomery St., Suite 800, San Francisco, CA 94104-1234");
  });
});

describe("shownCourts", () => {
  it("leaves out the row with no court, EOIR's test court and a court with nothing waiting or decided", () => {
    const got = shownCourts(doc([court("MIA", "MIAMI, FLORIDA", 5), court("", "", 9), court("TST", "TST", 3), court("OLD", "OLD COURT", 0, 0)]));
    expect(got.map((c) => c.code)).toEqual(["MIA"]);
  });

  it("names each court's page by its name, and by its code too when two courts share a name", () => {
    const got = shownCourts(doc([court("MIA", "MIAMI, FLORIDA", 5), court("ANN", "ANNANDALE, VIRGINIA", 9), court("ANA", "ANNANDALE, VIRGINIA", 3)]));
    expect(got.map((c) => c.slug)).toEqual(["annandale-virginia-ann", "miami-florida", "annandale-virginia-ana"]);
    expect(got[0]).toMatchObject({ title: "Annandale, Virginia", rank: 1 });
  });

  it("keeps the plain name for the court with the most cases waiting, and names the other by its code", () => {
    // EOIR files leftover cases under an old code with the same name (Annandale WAS beside ANN, Chelmsford LOW beside
    // CHE): a list or a page naming both alike can't be told apart.
    const got = shownCourts(doc([court("ANN", "ANNANDALE, VIRGINIA", 9), court("WAS", "ANNANDALE, VIRGINIA", 3), court("MIA", "MIAMI, FLORIDA", 5)]));
    const by = Object.fromEntries(got.map((c) => [c.code, c]));
    expect(by.ANN).toMatchObject({ title: "Annandale, Virginia", place: "Annandale, Virginia", codeNote: "" });
    expect(by.WAS).toMatchObject({ title: "Annandale, Virginia (court code WAS)", place: "Annandale, Virginia", codeNote: " (court code WAS)" });
    expect(by.MIA).toMatchObject({ title: "Miami, Florida", codeNote: "" });
    expect(new Set(got.map((c) => c.title)).size).toBe(got.length);
  });

  it("ranks by cases waiting, most first", () => {
    const got = shownCourts(doc([court("A", "A COURT", 1), court("B", "B COURT", 7), court("C", "C COURT", 3)]));
    expect(got.map((c) => [c.code, c.rank])).toEqual([["B", 1], ["C", 2], ["A", 3]]);
  });
});

describe("waitRows", () => {
  it("gives every band in order with its share, and nothing before the loader counts them", () => {
    const rows = waitRows({ pending_by_wait: { under_1: 5, "1_to_2": 2, "2_to_3": 0, "3_to_5": 2, "5_plus": 1 } });
    expect(rows.map((r) => [r.key, r.n, r.share])).toEqual([["under_1", 5, 0.5], ["1_to_2", 2, 0.2], ["2_to_3", 0, 0], ["3_to_5", 2, 0.2], ["5_plus", 1, 0.1]]);
    expect(waitRows({})).toEqual([]);
    expect(waitRows({ pending_by_wait: null })).toEqual([]);
  });
});

describe("outcomeRows", () => {
  it("keeps protection apart from removal, each with its share of the decisions", () => {
    const rows = outcomeRows({ removal: 6, protection: 1, relief: 1, voluntary_departure: 1, terminated: 1, other: 0 });
    expect(rows.map((r) => r.key)).toEqual(["removal", "protection", "relief", "voluntary_departure", "terminated", "other"]);
    expect(rows[0]).toMatchObject({ n: 6, share: 0.6 });
    expect(rows[1]).toMatchObject({ n: 1, share: 0.1 });
  });

  it("gives no share when nothing was decided", () => {
    const rows = outcomeRows({ removal: 0, protection: 0, relief: 0, voluntary_departure: 0, terminated: 0, other: 0 });
    expect(rows.every((r) => r.share === null)).toBe(true);
  });
});
