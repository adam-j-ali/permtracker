import { describe, expect, it } from "vitest";
import { casesNamedIn } from "./namedCases";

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
