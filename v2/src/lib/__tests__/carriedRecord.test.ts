/**
 * The case "Add to my cases" carries: kept from the address until it's saved or dropped, so leaving setup, a reload
 * or another tab doesn't lose it (src/lib/carriedCase.ts).
 */
import { beforeEach, describe, expect, it } from "vitest";

import {
  CARRIED_KEEP_MS,
  forgetCarriedRecord,
  recordIn,
  rememberCarriedRecord,
  storedRecordQuery,
} from "@/lib/carriedCase";
import { dolCarryHref, readDolCarry, type DolCarried } from "@/lib/dolCarried";

const RECORD: DolCarried = { caseNumber: "G-100-00000-000001", employer: "Example Co", title: "Engineer", filed: "2026-01-02" };
const search = dolCarryHref(RECORD)!.slice("/cases/new".length);
const stored = () => readDolCarry(new URLSearchParams(storedRecordQuery()));

beforeEach(() => localStorage.clear());

describe("reading the record an address carries", () => {
  it("reads it from the form's own address", () => {
    expect(recordIn(search)).toEqual(RECORD);
  });

  it("reads it from the page sign-in is asked to come back to", () => {
    expect(recordIn(`?next=${encodeURIComponent(`/cases/new${search}`)}`)).toEqual(RECORD);
  });

  it("reads nothing from an address without one", () => {
    expect(recordIn("?next=%2Fdashboard")).toBeNull();
    expect(recordIn("")).toBeNull();
  });
});

describe("keeping it", () => {
  it("is there later, and gone once its number is saved", () => {
    rememberCarriedRecord(RECORD);
    expect(stored()).toEqual(RECORD);
    forgetCarriedRecord("G-100-00000-000002");
    expect(stored()).toEqual(RECORD);
    forgetCarriedRecord(RECORD.caseNumber);
    expect(stored()).toBeNull();
  });

  it("is dropped when the person says no", () => {
    rememberCarriedRecord(RECORD);
    forgetCarriedRecord();
    expect(stored()).toBeNull();
  });

  it("isn't offered once it's old", () => {
    rememberCarriedRecord(RECORD, Date.now() - CARRIED_KEEP_MS - 1);
    expect(stored()).toBeNull();
  });
});
