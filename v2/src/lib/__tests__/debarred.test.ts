import { describe, expect, it } from "vitest";

import { debarredAnswer, debarredDays, type DebarredLists } from "@/lib/debarred";

const lists: DebarredLists = {
  asOf: "2026-12-22",
  pdfDate: "2026-12-18",
  h1bEffective: "2026-12-01",
  rows: [
    { program: "h2a", entity: "Hercules Staffing", slug: "hercules-staffing", from: "2025-05-01", to: "2028-04-30" },
    { program: "h2b", entity: "Northwind Labor LLC", slug: "northwind-labor-llc", from: "2027-01-10", to: "2028-01-09" },
    { program: "perm", entity: "Old Harbor Foods", slug: "old-harbor-foods", from: "2023-01-01", to: "2026-12-22" },
  ],
};
const answer = (name: string, slug: string, l: DebarredLists | null = lists) => debarredAnswer({ name, slug }, l, "2026-12-23");

describe("debarredAnswer", () => {
  it("names the program, the period and DOL's own spelling, then the programs whose lists don't name it", () => {
    expect(answer("Hercules Staffing LLC", "hercules-staffing-llc")).toEqual({
      listed: true,
      lines: [
        "H-2A: DOL's debarment list names Hercules Staffing, barred May 1, 2025 to Apr 30, 2028. Check that it's the same company.",
        "PERM, H-1B and H-2B: DOL's debarment lists don't name it.",
      ],
      source: "DOL's PERM, H-2A and H-2B lists, last modified Dec 18, 2026, and its H-1B list, effective Dec 1, 2026. We read them Dec 22, 2026. A suspension that isn't a debarment isn't on them.",
    });
  });

  it("says a bar that hasn't started is still to start", () => {
    expect(answer("Northwind Labor", "northwind-labor").lines[0]).toContain("barred starting Jan 10, 2027 to Jan 9, 2028");
  });

  it("says a permanent bar is permanent, never a day in the year 9999", () => {
    const l: DebarredLists = { ...lists, rows: [
      { program: "h2b", entity: "Everlast Labor", slug: "everlast-labor", from: "2014-08-01", to: "9999-12-31" },
      { program: "h2b", entity: "Nostart Labor", slug: "nostart-labor", from: "", to: "9999-12-31" },
    ] };
    expect(answer("Everlast Labor", "everlast-labor", l).lines[0]).toContain("Everlast Labor, barred permanently, from Aug 1, 2014. Check");
    expect(answer("Nostart Labor", "nostart-labor", l).lines[0]).toContain("Nostart Labor, barred permanently. Check");
    expect(debarredDays("2014-08-01", "9999-12-31")).toBe("permanent, from Aug 1, 2014");
    expect(debarredDays("", "9999-12-31")).toBe("permanent, no start day given");
  });

  it("says an H-2B bar in force stops PERM and LCA filings too, and one still to start doesn't yet", () => {
    // 20 CFR 655.73(i): barred "from filing any labor certification applications or labor condition applications".
    const l: DebarredLists = { ...lists, rows: [{ program: "h2b", entity: "Everlast Labor", slug: "everlast-labor", from: "2026-08-01", to: "2028-07-31" }] };
    expect(answer("Everlast Labor", "everlast-labor", l).lines).toEqual([
      "H-2B: DOL's debarment list names Everlast Labor, barred Aug 1, 2026 to Jul 31, 2028. Check that it's the same company.",
      "While an H-2B debarment lasts, the employer can't file any labor certification application or LCA with DOL, PERM included.",
      "PERM, H-1B and H-2A: DOL's debarment lists don't name it.",
    ]);
    expect(answer("Northwind Labor", "northwind-labor").lines).toHaveLength(2);
  });

  it("doesn't call an ended bar a bar", () => {
    expect(answer("Old Harbor Foods", "old-harbor-foods")).toMatchObject({ listed: false, lines: ["PERM, H-1B, H-2A and H-2B: DOL's debarment lists don't name it."] });
  });

  it("says when it can't tell: a name too short to match, or lists it couldn't read", () => {
    expect(answer("Acme Inc", "acme-inc").lines[0]).toContain("too short");
    expect(answer("Hercules Staffing", "hercules-staffing", null).lines[0]).toContain("couldn't be read");
    for (const a of [answer("Acme Inc", "acme-inc"), answer("Hercules Staffing", "hercules-staffing", null)]) expect(a.lines.join(" ")).not.toMatch(/don't name|doesn't name/);
  });

  it("never says an employer isn't suspended or isn't barred", () => {
    for (const l of [lists, null]) for (const s of ["hercules-staffing", "nobody-listed-here", "acme-inc"]) {
      const a = answer(s, s, l);
      expect([...a.lines, a.source].join(" ")).not.toMatch(/not (suspended|barred|debarred)|isn't (suspended|barred)|in the clear/i);
    }
  });
});
