import { describe, expect, it } from "vitest";

import { casePriorityDate } from "./priorityDate";

describe("a case's priority date, by 8 CFR 204.5(d)", () => {
  it("is the ETA 9089's filing day when the I-140 rests on a labor certification", () => {
    for (const cat of ["EB-2", "EB-3", undefined]) {
      expect(casePriorityDate({ i140Category: cat, eta9089FilingDate: "2025-03-04", i140FilingDate: "2026-01-10" })).toEqual({
        date: "2025-03-04",
        from: "eta9089",
      });
    }
  });

  it("is the I-140's filing day for EB-1 and a national interest waiver, which need none", () => {
    for (const cat of ["EB-1", "EB-2-NIW"]) {
      expect(casePriorityDate({ i140Category: cat, eta9089FilingDate: "2025-03-04", i140FilingDate: "2026-01-10" })).toEqual({
        date: "2026-01-10",
        from: "i140",
      });
    }
  });

  it("is null until that day is on the case", () => {
    expect(casePriorityDate({ i140Category: "EB-2", i140FilingDate: "2026-01-10" })).toBeNull();
    expect(casePriorityDate({ i140Category: "EB-1", eta9089FilingDate: "2025-03-04" })).toBeNull();
  });
});

describe("a family-based case's priority date, by 8 CFR 204.1(b)", () => {
  // eCFR, read Nov 29 2026: "The filing date of a petition is the date it is properly filed and received by USCIS.
  // That date will constitute the priority date."
  it("is the I-130's filing day, whatever else is on the case", () => {
    expect(
      casePriorityDate({ caseBasis: "family", i130FilingDate: "2024-03-01", eta9089FilingDate: "2023-01-01", i140FilingDate: "2023-06-01" }),
    ).toEqual({ date: "2024-03-01", from: "i130" });
  });

  it("is null until the I-130's filing day is on the case", () => {
    // The receipt notice's day isn't the filing day: a case holding only the receipt has no priority date yet.
    const onlyReceipt = { caseBasis: "family" as const, i130ReceiptDate: "2024-03-08" };
    expect(casePriorityDate(onlyReceipt)).toBeNull();
    expect(casePriorityDate({ caseBasis: "family" })).toBeNull();
  });

  it("leaves an employment case's rule alone: an I-130 date on one isn't its priority date", () => {
    expect(casePriorityDate({ i130FilingDate: "2024-03-01", eta9089FilingDate: "2025-03-04" })).toEqual({
      date: "2025-03-04",
      from: "eta9089",
    });
  });
});

describe("a case's priority date by its preference category", () => {
  it("is the I-140's filing day for every category that needs no labor certification, EB-4 and EB-5 included", () => {
    for (const ebCategory of ["EB-1A", "EB-1B", "EB-1C", "EB-2-NIW", "EB-4", "EB-5"] as const) {
      expect(casePriorityDate({ ebCategory, eta9089FilingDate: "2025-03-04", i140FilingDate: "2026-01-10" }), ebCategory).toEqual({
        date: "2026-01-10",
        from: "i140",
      });
    }
  });

  it("is the ETA 9089's filing day for EB-2 and EB-3, whatever the older I-140 category says", () => {
    for (const ebCategory of ["EB-2", "EB-3-professional", "EB-3-skilled", "EB-3-other"] as const) {
      expect(casePriorityDate({ ebCategory, i140Category: "EB-2-NIW", eta9089FilingDate: "2025-03-04", i140FilingDate: "2026-01-10" })).toEqual({
        date: "2025-03-04",
        from: "eta9089",
      });
    }
  });
});

// 8 CFR 204.5(e)(1) (eCFR, read Dec 14 2026): an approved EB-1, EB-2 or EB-3 petition gives its priority date to any
// later petition in those three classifications, and the earliest of several wins.
describe("casePriorityDate: a priority date kept from an earlier approved I-140", () => {
  it("is the case's date when it's earlier than the new filing's", () => {
    expect(casePriorityDate({ caseBasis: "employment", ebCategory: "EB-3-professional", eta9089FilingDate: "2025-06-02", retainedPriorityDate: "2019-04-11" })).toEqual({ date: "2019-04-11", from: "retained" });
  });

  it("gives way to the new filing's date when that one is earlier", () => {
    expect(casePriorityDate({ caseBasis: "employment", ebCategory: "EB-2", eta9089FilingDate: "2018-01-05", retainedPriorityDate: "2019-04-11" })).toEqual({ date: "2018-01-05", from: "eta9089" });
  });

  it("stands alone before the new petition's own date is on the case", () => {
    expect(casePriorityDate({ caseBasis: "employment", ebCategory: "EB-2-NIW", retainedPriorityDate: "2020-09-30" })).toEqual({ date: "2020-09-30", from: "retained" });
  });

  it("never carries into EB-4, EB-5 or a family case, and ignores a day that isn't a date", () => {
    expect(casePriorityDate({ caseBasis: "employment", ebCategory: "EB-5", i140FilingDate: "2025-01-02", retainedPriorityDate: "2019-04-11" })).toEqual({ date: "2025-01-02", from: "i140" });
    expect(casePriorityDate({ caseBasis: "family", i130FilingDate: "2024-03-01", retainedPriorityDate: "2019-04-11" })).toEqual({ date: "2024-03-01", from: "i130" });
    expect(casePriorityDate({ caseBasis: "employment", ebCategory: "EB-2", eta9089FilingDate: "2025-06-02", retainedPriorityDate: "2019-4-11" })).toEqual({ date: "2025-06-02", from: "eta9089" });
  });
});
