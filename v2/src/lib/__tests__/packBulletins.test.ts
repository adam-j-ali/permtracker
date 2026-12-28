import { describe, expect, it } from "vitest";

import { packBulletins, unpackBulletins } from "@/lib/packBulletins";
import type { BulletinMonth } from "@/lib/perm";

describe("the packed bulletin archive", () => {
  // The calculators read every cutoff from the unpacked months, so a cell moved by one month is a wrong date.
  const months: BulletinMonth[] = [
    { bulletinMonth: "2026-01", finalAction: { EB2: { india: "15JUL13", worldwide: "C" } }, datesForFiling: {} },
    { bulletinMonth: "2026-02", finalAction: { EB2: { india: "15JUL13", worldwide: "C" } }, datesForFiling: { EB2: { india: "15JAN15" } } },
    { bulletinMonth: "2026-03", finalAction: { EB2: { india: "15SEP13" }, EB3: { china: "U" } }, datesForFiling: {} },
  ];

  it("gives back every cell in its own month, and no cell where none was printed", () => {
    expect(unpackBulletins(packBulletins(months))).toEqual(months);
  });

  it("writes a cutoff that held as one run", () => {
    expect(packBulletins(months).lines["finalAction|EB2|india"]).toBe("15JUL13*2,15SEP13");
  });
});
