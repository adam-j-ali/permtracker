import { describe, expect, it } from "vitest";

import { courtPageNote, courtPagesFor, unpackCourtPages, type PackedCourtPage } from "../courtPages";

/** The immigration courts and judges, found by name in every search box. */
const ROWS: PackedCourtPage[] = [
  ["c", "miami-florida", "Miami, Florida", 300_000],
  ["c", "annandale-virginia-ann", "Annandale, Virginia", 11_652],
  ["c", "annandale-virginia-was", "Annandale, Virginia (court code WAS)", 1],
  ["j", "anna-diao", "Anna Diao", 4_000],
  ["j", "miami-smith", "Miami Smith", 1],
];
const pages = unpackCourtPages(ROWS);
const found = (line: string, max = { court: 2, judge: 2 }) => courtPagesFor(line, pages, max).map((p) => p.href);

describe("courts and judges by name", () => {
  it("finds a court by its city, both of its codes, and never an employer's worth of noise", () => {
    expect(found("annandale")).toEqual(["/immigration-courts/annandale-virginia-ann", "/immigration-courts/annandale-virginia-was"]);
    expect(found("Annandale Immigration Court")).toEqual(found("annandale"));
    expect(found("acme robotics")).toEqual([]);
  });

  it("keeps to the kind the line names", () => {
    expect(found("miami")).toEqual(["/immigration-courts/miami-florida", "/immigration-judges/miami-smith"]);
    expect(found("miami court")).toEqual(["/immigration-courts/miami-florida"]);
    expect(found("judge miami")).toEqual(["/immigration-judges/miami-smith"]);
  });

  it("lists nothing for the kind's word alone, and no more than asked", () => {
    for (const line of ["", "a", "immigration court", "judges"]) expect(found(line), line).toEqual([]);
    expect(found("ann", { court: 1, judge: 1 })).toEqual(["/immigration-courts/annandale-virginia-ann", "/immigration-judges/anna-diao"]);
  });

  it("says what the number beside a name counts", () => {
    expect(pages.map((p) => courtPageNote(p, String))).toEqual(["300000 cases waiting", "11652 cases waiting", "1 case waiting", "4000 decisions", "1 decision"]);
  });
});
