import { describe, expect, it } from "vitest";

import { formDay, formTrips } from "../trips";

const row = (left: string, returned: string) => ({ left, returned, countries: "" });

describe("formTrips", () => {
  it("lists the trips in the years counted, newest first, without day trips", () => {
    const rows = [row("2020-01-01", "2020-02-01"), row("2021-12-01", "2022-01-05"), row("2023-05-01", "2023-05-01"), row("2025-03-01", "2025-03-09"), row("2027-02-01", "2027-02-09")];
    expect(formTrips(rows, "2021-12-29", "2026-12-29").map((t) => t.left)).toEqual(["2025-03-01", "2021-12-01"]);
    expect(formDay("2025-03-01")).toBe("03/01/2025");
  });
});
