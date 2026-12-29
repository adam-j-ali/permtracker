import { describe, it, expect } from "vitest";
import {
  CASE_BASES,
  basisChangeRefused,
  FAMILY_CATEGORIES,
  GREEN_CARD_DATE_FIELDS,
  GREEN_CARD_FIELD_LABELS,
  GREEN_CARD_RECEIPT_FIELDS,
  GREEN_CARD_STEP_DATE_FIELDS,
  GREEN_CARD_TEXT_FIELDS,
  I130_DATE_FIELDS,
  bulletinCategoryOf,
  bulletinLineOf,
  caseBasisOf,
  familyBulletinCategoryOf,
  hasGreenCardDates,
  isCaseBasis,
  isFamilyBased,
  isFamilyCategory,
  pickGreenCardDates,
  pickGreenCardFields,
} from "./greenCard";

describe("A case's basis: employment or family", () => {
  it("is one of two, and a case saved before the choice existed is employment-based (every case was a PERM)", () => {
    expect(CASE_BASES).toEqual(["employment", "family", "asylum", "tps", "daca", "n400", "o1", "opt", "i751", "h4", "k1", "other"]);
    expect(caseBasisOf({ caseBasis: "tps" })).toBe("tps");
    expect(caseBasisOf({ caseBasis: "daca" })).toBe("daca");
    expect(isCaseBasis("family")).toBe(true);
    expect(isCaseBasis("Family")).toBe(false);
    expect(caseBasisOf({})).toBe("employment");
    expect(caseBasisOf({ caseBasis: null })).toBe("employment");
    expect(caseBasisOf({ caseBasis: "employment" })).toBe("employment");
    expect(caseBasisOf({ caseBasis: "family" })).toBe("family");
    expect(isFamilyBased({ caseBasis: "family" })).toBe(true);
    expect(isFamilyBased({})).toBe(false);
  });

  it("is chosen once: an update may resend it, never change it", () => {
    expect(basisChangeRefused({ caseBasis: "family" }, undefined)).toBeNull();
    expect(basisChangeRefused({ caseBasis: "family" }, "family")).toBeNull();
    // A case saved before the choice existed is employment-based, so resending that is no change.
    expect(basisChangeRefused({}, "employment")).toBeNull();
    expect(basisChangeRefused({}, "family")).toMatch(/can't be changed/);
    expect(basisChangeRefused({ caseBasis: "family" }, "employment")).toMatch(/can't be changed/);
  });
});

describe("Family categories", () => {
  it("holds the immediate relative and the four family preferences, F2 split as the bulletin splits it", () => {
    expect(FAMILY_CATEGORIES).toEqual(["IR", "F1", "F2A", "F2B", "F3", "F4"]);
    expect(isFamilyCategory("F2A")).toBe(true);
    expect(isFamilyCategory("F2")).toBe(false);
    expect(isFamilyCategory("EB-2")).toBe(false);
  });

  it("names the family bulletin row; an immediate relative has none (no annual limit, never in the bulletin)", () => {
    expect(familyBulletinCategoryOf({ caseBasis: "family", familyCategory: "F1" })).toBe("F1");
    expect(familyBulletinCategoryOf({ caseBasis: "family", familyCategory: "F2A" })).toBe("F2A");
    expect(familyBulletinCategoryOf({ caseBasis: "family", familyCategory: "F4" })).toBe("F4");
    expect(familyBulletinCategoryOf({ caseBasis: "family", familyCategory: "IR" })).toBeNull();
    expect(familyBulletinCategoryOf({ caseBasis: "family" })).toBeNull();
    // A family category on an employment case names nothing.
    expect(familyBulletinCategoryOf({ familyCategory: "F3" })).toBeNull();
  });

  it("never gives a family case an employment row, even with an older I-140 category on it", () => {
    expect(bulletinCategoryOf({ caseBasis: "family", i140Category: "EB-3" })).toBeNull();
    expect(bulletinCategoryOf({ caseBasis: "family", ebCategory: "EB-2" })).toBeNull();
    expect(bulletinCategoryOf({ ebCategory: "EB-2" })).toBe("EB2");
  });

  it("names the case's whole line: which chart set, which row, which column", () => {
    expect(bulletinLineOf({ ebCategory: "EB-2", countryOfBirth: "IN" })).toEqual({
      set: "employment",
      category: "EB2",
      country: "india",
    });
    expect(bulletinLineOf({ caseBasis: "family", familyCategory: "F2A", countryOfBirth: "MX" })).toEqual({
      set: "family",
      category: "F2A",
      country: "mexico",
    });
    // Born in India, charged to a spouse's Canada: the rest of the world's column.
    expect(
      bulletinLineOf({ caseBasis: "family", familyCategory: "F3", countryOfBirth: "IN", chargeabilityCountry: "CA" }),
    ).toEqual({ set: "family", category: "F3", country: "worldwide" });
    expect(bulletinLineOf({ caseBasis: "family", familyCategory: "IR", countryOfBirth: "MX" })).toBeNull();
    expect(bulletinLineOf({ caseBasis: "family", familyCategory: "F1" })).toBeNull();
    expect(bulletinLineOf({})).toBeNull();
  });
});

describe("The I-130's fields", () => {
  it("are text fields like the rest, the receipt number among the receipts, each with a label", () => {
    expect(I130_DATE_FIELDS).toEqual(["i130FilingDate", "i130ReceiptDate", "i130ApprovalDate", "i130DenialDate"]);
    for (const f of I130_DATE_FIELDS) {
      expect(GREEN_CARD_DATE_FIELDS).toContain(f);
      expect(GREEN_CARD_TEXT_FIELDS).toContain(f);
    }
    expect(GREEN_CARD_RECEIPT_FIELDS).toContain("i130ReceiptNumber");
    for (const f of [...GREEN_CARD_TEXT_FIELDS, "caseBasis", "familyCategory"] as const) {
      expect(GREEN_CARD_FIELD_LABELS[f]).toBeTruthy();
    }
  });

  it("don't count as a step past the petition: an I-130 date alone starts neither the I-485 nor the consulate", () => {
    for (const f of I130_DATE_FIELDS) {
      expect(GREEN_CARD_STEP_DATE_FIELDS).not.toContain(f);
      expect(hasGreenCardDates({ [f]: "2026-01-02" })).toBe(false);
    }
  });

  it("travel with the case: the dates for the timeline, and the basis and category for the form", () => {
    expect(pickGreenCardDates({ i130FilingDate: "2025-01-02", i130ApprovalDate: null })).toEqual({
      i130FilingDate: "2025-01-02",
    });
    expect(
      pickGreenCardFields({ caseBasis: "family", familyCategory: "F2A", i130ReceiptNumber: "IOE0000000012" }),
    ).toEqual({ caseBasis: "family", familyCategory: "F2A", i130ReceiptNumber: "IOE0000000012" });
  });
});
