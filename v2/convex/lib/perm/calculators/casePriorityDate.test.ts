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
