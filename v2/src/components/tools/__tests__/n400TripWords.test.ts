import { describe, expect, it } from "vitest";

import { n400TripsCheck } from "@/lib/perm";
import { abroadWords, VERDICT } from "../n400/trips";

const one = (left: string, returned: string) => n400TripsCheck({ path: "five", filingOn: "2026-12-29", trips: [{ left, returned }] }).trips[0]!;

describe("a long trip partly before the years USCIS counts", () => {
  it("says how many of its days count, beside the verdict those days give", () => {
    const t = one("2021-06-01", "2022-02-01");
    expect([t.daysAbroad, t.inPeriod]).toEqual([244, 34]);
    expect(abroadWords(t)).toBe("244 days abroad, 34 of them in the years USCIS counts.");
    expect(VERDICT[t.verdict].words).toBe("Doesn't break your residence");
  });

  it("says the length alone when every day counts or none does", () => {
    expect(abroadWords(one("2024-01-05", "2024-08-10"))).toBe("217 days abroad.");
    expect(abroadWords(one("2020-01-05", "2020-08-10"))).toBe("217 days abroad.");
    expect(abroadWords(one("2024-01-05", "2024-01-07"))).toBe("1 day abroad.");
  });
});
