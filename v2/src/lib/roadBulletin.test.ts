import { describe, expect, it } from "vitest";

import { roadBulletinSheet } from "./roadBulletin";

// The November 2026 bulletin as the archive holds it. Its cells were checked one by one against State's own page
// (the capture in public/images/road/visa-bulletin-nov-2026.webp), so this is the known-good case.
const NOV_2026 = {
  EB1: { worldwide: "C", china: "01AUG23", india: "01FEB23", mexico: "C", philippines: "C" },
  EB2: { worldwide: "01APR25", china: "01OCT21", india: "01NOV13", mexico: "01APR25", philippines: "01APR25" },
  EB3: { worldwide: "15JUN24", china: "22JAN22", india: "22JAN14", mexico: "15JUN24", philippines: "15AUG23" },
  EW3: { worldwide: "01JUN22", china: "01OCT19", india: "22JAN14", mexico: "01JUN22", philippines: "01JAN22" },
  EB4: { worldwide: "15DEC22", china: "15DEC22", india: "15DEC22", mexico: "15DEC22", philippines: "15DEC22" },
  EB5: { worldwide: "C", china: "01DEC16", india: "01DEC23", mexico: "C", philippines: "C" },
  EB5R: { worldwide: "C", china: "C", india: "C", mexico: "C", philippines: "C" },
  EB5HU: { worldwide: "C", china: "C", india: "C", mexico: "C", philippines: "C" },
  EB5I: { worldwide: "C", china: "C", india: "C", mexico: "C", philippines: "C" },
};

describe("roadBulletinSheet", () => {
  it("lays the bulletin out as State's chart prints it: State's row names, in State's order", () => {
    const sheet = roadBulletinSheet("2026-11", NOV_2026);
    expect(sheet.title).toBe("Visa Bulletin For November 2026");
    expect(sheet.rows.map((r) => r.label)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "Other Workers",
      "4th",
      "5th Unreserved (including C5, T5, I5, R5, NU, RU)",
      "5th Set Aside: Rural (20%, including NR, RR)",
      "5th Set Aside: High Unemployment (10%, including NH, RH)",
      "5th Set Aside: Infrastructure (2%, including RI)",
    ]);
  });

  it("prints each cell as State wrote it, in State's column order", () => {
    const sheet = roadBulletinSheet("2026-11", NOV_2026);
    expect(sheet.columns).toEqual([
      "All Chargeability Areas Except Those Listed",
      "CHINA-mainland born",
      "INDIA",
      "MEXICO",
      "PHILIPPINES",
    ]);
    const cells = Object.fromEntries(sheet.rows.map((r) => [r.label, r.cells]));
    expect(cells["1st"]).toEqual(["C", "01AUG23", "01FEB23", "C", "C"]);
    expect(cells["3rd"]).toEqual(["15JUN24", "22JAN22", "22JAN14", "15JUN24", "15AUG23"]);
    expect(cells["Other Workers"]).toEqual(["01JUN22", "01OCT19", "22JAN14", "01JUN22", "01JAN22"]);
    expect(cells["5th Unreserved (including C5, T5, I5, R5, NU, RU)"]).toEqual(["C", "01DEC16", "01DEC23", "C", "C"]);
  });

  it("leaves out a row the archive doesn't hold, and never invents a cell", () => {
    const { EB5I: _gone, ...rest } = NOV_2026;
    void _gone;
    const partial = { ...rest, EB4: { worldwide: "15DEC22", china: "15DEC22", india: "15DEC22", mexico: "15DEC22" } };
    const sheet = roadBulletinSheet("2026-11", partial);
    expect(sheet.rows.some((r) => r.label.includes("Infrastructure"))).toBe(false);
    // A country State printed nothing for stays empty rather than borrowing a neighbour's date.
    expect(sheet.rows.find((r) => r.label === "4th")?.cells).toEqual(["15DEC22", "15DEC22", "15DEC22", "15DEC22", ""]);
  });

  it("refuses a bulletin without the first three categories, so a broken read keeps the last good picture", () => {
    expect(() => roadBulletinSheet("2026-12", { EB4: NOV_2026.EB4 })).toThrow(/first three/);
    expect(() => roadBulletinSheet("2026-13", NOV_2026)).toThrow(/month/);
  });
});
