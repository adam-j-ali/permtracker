import { describe, expect, it } from "vitest";

import { debarredLine, type DebarredLists } from "@/lib/debarred";

const lists: DebarredLists = {
  asOf: "2026-12-22",
  rows: [
    { program: "h2a", entity: "Hercules Staffing", slug: "hercules-staffing", from: "2025-05-01", to: "2028-04-30" },
    { program: "h2b", entity: "Northwind Labor LLC", slug: "northwind-labor-llc", from: "2027-01-10", to: "2028-01-09" },
    { program: "perm", entity: "Old Harbor Foods", slug: "old-harbor-foods", from: "2023-01-01", to: "2026-12-22" },
  ],
};
const line = (name: string, slug: string, l: DebarredLists | null = lists) => debarredLine({ name, slug }, l, "2026-12-23");

describe("debarredLine", () => {
  it("names the program, the period and DOL's own spelling", () => {
    expect(line("Hercules Staffing LLC", "hercules-staffing-llc")).toEqual({
      listed: true,
      text: "DOL's debarment lists bar a matching name from H-2A filings, May 1, 2025 to Apr 30, 2028 (listed as Hercules Staffing). Check that it's the same company.",
    });
  });

  it("says a bar that hasn't started is still to start", () => {
    expect(line("Northwind Labor", "northwind-labor")!.text).toContain("H-2B filings, starting Jan 10, 2027 to Jan 9, 2028");
  });

  it("doesn't call an ended bar a bar", () => {
    expect(line("Old Harbor Foods", "old-harbor-foods")!.listed).toBe(false);
  });

  it("never says a name is clear when it can't tell: a name too short to match, or lists it couldn't read", () => {
    expect(line("Acme Inc", "acme-inc")).toBeNull();
    expect(line("Hercules Staffing", "hercules-staffing", null)).toBeNull();
  });
});
