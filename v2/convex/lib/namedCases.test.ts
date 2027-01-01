import { describe, expect, it } from "vitest";
import { casesNamedIn, roadMeant } from "./namedCases";

const PETROV = { id: 1, employerName: "Meridian Microsystems, Inc.", beneficiaryIdentifier: "D. Petrov" };
const LINDGREN = { id: 2, employerName: "Meridian Microsystems, Inc.", beneficiaryIdentifier: "O. Lindgren" };
const VENTER = { id: 3, employerName: "Northwind Analytics", beneficiaryIdentifier: "P. Venter" };
const NOBODY = { id: 4, employerName: "United Freight LLC", beneficiaryIdentifier: "[NEEDS ENTRY]" };
const ALL = [PETROV, LINDGREN, VENTER, NOBODY];
const ids = (text: string) => casesNamedIn(text, ALL).cases.map((c) => c.id);

describe("casesNamedIn", () => {
  it("goes by the worker, in full or by last name, before the employer", () => {
    expect(ids("P. Venter also had a radio ad on September 3")).toEqual([3]);
    expect(ids("Venter's radio ad ran September 3")).toEqual([3]);
    expect(ids("The Meridian PWD for O. Lindgren came back")).toEqual([2]);
  });
  it("goes by the employer when no worker is named, every case it has", () => {
    expect(ids("The PWD came back for Meridian")).toEqual([1, 2]);
    expect(ids("northwind analytics filed today")).toEqual([3]);
    expect(ids("United Freight filed today")).toEqual([4]);
  });
  it("names nobody in ordinary words", () => {
    expect(ids("yes, do that")).toEqual([]);
    expect(ids("It needs entry in the United States")).toEqual([]);
    expect(ids("")).toEqual([]);
  });
});

describe("roadMeant", () => {
  const made = (_id: string, _creationTime: number, more: object = {}) => ({ _id, _creationTime, employerName: "", ownCase: true, ...more });
  const ROAD = made("road", 1, { ownRoad: true, employerName: "Northwind Analytics" });
  const SECOND = made("second", 2);
  const SPOUSE = made("spouse", 3, { householdRole: "spouse" });
  const H1B = made("h1b", 4, { caseType: "h1b", ownVisa: true });
  const MINE = [ROAD, SECOND, SPOUSE, H1B];
  const meant = (words: string, picked: string) => roadMeant(words, MINE, picked)?._id ?? null;

  it("is their own road when they named nobody and another case like it was picked", () => {
    expect(meant("My I-485 interview is on February 10", "second")).toBe("road");
    expect(meant("My I-485 interview is on February 10", "spouse")).toBe("road");
  });
  it("is nothing when the case picked is theirs, their spouse's as said, or of another kind", () => {
    expect(meant("My I-485 interview is on February 10", "road")).toBeNull();
    expect(meant("My wife's interview is on February 10", "spouse")).toBeNull();
    expect(meant("It got extended to September 30 2030", "h1b")).toBeNull();
  });
});
