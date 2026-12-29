import { describe, expect, it } from "vitest";

import { firmRoadRefused, firmRoadsOffered } from "./firmRoads";
import { ALL_CLOSED } from "./roadSwitches";

const ALL_OPEN = { tps: true, daca: true, n400: true, o1: true, opt: true, i751: true, h4: true, k1: true, other: true };

describe("a client's asylum, TPS, DACA and other cases", () => {
  it("can't be made by the managing side while the switch is off, and a person's own always can", () => {
    for (const basis of ["asylum", "tps", "daca", "n400", "o1", "opt", "i751", "h4", "k1"]) {
      expect(firmRoadRefused(basis, false, false), basis).toMatch(/can't be added for a client yet/);
      expect(firmRoadRefused(basis, true, false), basis).toBeNull();
      expect(firmRoadRefused(basis, false, true), basis).toBeNull();
    }
    for (const basis of ["employment", "family", undefined]) expect(firmRoadRefused(basis, false, false)).toBeNull();
  });

  it("offers only the kinds whose own switch is on", () => {
    expect(firmRoadsOffered(false, ALL_OPEN)).toEqual([]);
    expect(firmRoadsOffered(true, ALL_CLOSED)).toEqual(["asylum"]);
    expect(firmRoadsOffered(true, ALL_OPEN)).toHaveLength(10);
  });
});
