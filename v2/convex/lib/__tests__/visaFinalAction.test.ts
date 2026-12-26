import { describe, expect, it } from "vitest";

import { bulletinLineOf } from "../perm/greenCard";
import { caseRoadView } from "../road/caseRoadView";
import { finalActionCurrent, takesVisaNumber, withFinalAction, type FinalActionChart } from "../road/visaFinalAction";

// The emails' and Telegram's visa step: a visa number is available only once the priority date is earlier than the
// newest Final Action cutoff. A filed I-485 never stands in for it (USCIS often takes I-485s by Dates for Filing, and an
// EB-2 India filer can then wait years).
const india = { caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", greenCardPath: "adjustment", eta9089FilingDate: "2014-06-01" };
const chartWith = (cell: string): FinalActionChart => {
  const line = bulletinLineOf(india as never)!;
  return { [line.category]: { [line.country]: cell } };
};

describe("finalActionCurrent", () => {
  it("is current only for a priority date earlier than the cutoff", () => {
    expect(finalActionCurrent(india, chartWith("01JAN13"))).toBe(false);
    expect(finalActionCurrent({ ...india, eta9089FilingDate: "2012-06-01" }, chartWith("01JAN13"))).toBe(true);
    expect(finalActionCurrent({ ...india, eta9089FilingDate: "2013-01-01" }, chartWith("01JAN13"))).toBe(false);
  });

  it("reads C as current and U as unavailable, and can't read a missing cell, line or date", () => {
    expect(finalActionCurrent(india, chartWith("C"))).toBe(true);
    expect(finalActionCurrent(india, chartWith("U"))).toBe(false);
    expect(finalActionCurrent(india, {})).toBeNull();
    expect(finalActionCurrent({ ...india, countryOfBirth: undefined }, chartWith("C"))).toBeNull();
    expect(finalActionCurrent(india, null)).toBeNull();
  });
});

describe("takesVisaNumber", () => {
  it("is every employment case and a family one, but never an immediate relative, an asylee or another road's", () => {
    for (const c of [{}, india, { caseBasis: "family", familyCategory: "F2A" }, { caseBasis: "family" }]) expect(takesVisaNumber(c)).toBe(true);
    for (const c of [{ caseBasis: "family", familyCategory: "IR" }, { caseBasis: "asylum" }, { caseBasis: "k1" }]) expect(takesVisaNumber(c)).toBe(false);
  });
});

describe("the road read with the chart", () => {
  const filed = { ...india, caseStatus: "i485", i140ApprovalDate: "2026-01-05", i485FilingDate: "2026-03-02" };
  const stateOf = (c: object) => Object.fromEntries(caseRoadView(c as never).map((s) => [s.id, s.state]));

  it("keeps an I-485 filer behind the Final Action cutoff waiting on the visa step", () => {
    const [c] = withFinalAction([filed], chartWith("01JAN13"));
    expect(stateOf(c!)).toMatchObject({ visa: "now", i485: "now" });
  });

  it("ticks the visa step once the cutoff passes the priority date", () => {
    const [c] = withFinalAction([filed], chartWith("C"));
    expect(stateOf(c!)).toMatchObject({ visa: "done", i485: "now" });
  });

  it("leaves the step open, never ticked, when the chart couldn't be read", () => {
    const [c] = withFinalAction([filed], null);
    expect(stateOf(c!).visa).toBe("now");
  });

  it("marks a case it couldn't be read for, and leaves one with no place in the bulletin alone", () => {
    expect(withFinalAction([filed], null)[0]).toEqual({ ...filed, visaUnread: true });
    expect(withFinalAction([filed], {})[0]).toEqual({ ...filed, visaUnread: true });
    for (const c of [{ ...filed, countryOfBirth: undefined }, { ...filed, caseBasis: "asylum", ebCategory: undefined }, { ...filed, eta9089FilingDate: undefined }]) {
      expect(withFinalAction([c], null)[0]).toEqual(c);
      expect(withFinalAction([c], chartWith("C"))[0]).toEqual(c);
    }
  });
});
