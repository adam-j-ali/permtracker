/** A mistyped year is refused, and a long real wait still saves (V-DT-03, ./dates.ts). */
import { describe, expect, it } from "vitest";
import { mapToValidatorFormat, validateCase } from "../index";
import { validateWorkVisa } from "./workVisa";

const TODAY = "2026-12-22";
const far = (c: Record<string, unknown>) =>
  validateCase(mapToValidatorFormat(c as never), { today: TODAY }).errors.filter((e) => e.ruleId === "V-DT-03").map((e) => e.field);

describe("no date further ahead than a real step reaches", () => {
  it("refuses a mistyped year on a PERM step", () => {
    expect(far({ pwdFilingDate: "2062-03-01" })).toEqual(["pwd_filing_date"]);
    expect(far({ eta9089FilingDate: "2036-03-01" })).toEqual(["eta9089_filing_date"]);
    expect(far({ i140FilingDate: "2206-03-01" })).toEqual(["i140_filing_date"]);
  });

  it("refuses a mistyped century on a green card step", () => {
    expect(far({ i485FilingDate: "2206-03-01" })).toEqual(["i485_filing_date"]);
  });

  it("lets a real long wait save: an I-485 planned for a bulletin date decades out, a ten-year passport", () => {
    expect(far({ i485FilingDate: "2052-08-01", passportExpirationDate: "2036-12-01" })).toEqual([]);
    expect(far({ i485FilingDate: "2056-12-22" })).toEqual([]);
    expect(far({ i485FilingDate: "2056-12-23" })).toEqual(["i485_filing_date"]);
  });

  it("lets a PERM step planned a few years out save, to the day the bound falls on", () => {
    expect(far({ i140FilingDate: "2030-06-01" })).toEqual([]);
    expect(far({ pwdFilingDate: "2033-12-22" })).toEqual([]);
    expect(far({ pwdFilingDate: "2033-12-23" })).toEqual(["pwd_filing_date"]);
  });

  it("holds an H-1B's and an H-2's dates to it too", () => {
    const wv = (d: Record<string, string>) => validateWorkVisa(d, TODAY).errors.map((e) => `${e.ruleId}:${e.field}`);
    expect(wv({ h1bEndDate: "2092-09-30" })).toEqual(["V-WV-05:h1bEndDate"]);
    expect(wv({ h1bStartDate: "2027-10-01", h1bEndDate: "2030-09-30" })).toEqual([]);
  });
});
