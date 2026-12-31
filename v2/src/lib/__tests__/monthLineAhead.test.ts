import { describe, expect, it } from "vitest";

import { monthLineAhead } from "../monthLineAhead";

const months = [
  { month: "2026-07", pending: 900 },
  { month: "2026-04", pending: 30 },
  { month: "2026-05", pending: 200 },
  { month: "2026-06", pending: 800 },
  { month: "2026-08", pending: 1000 },
  { month: "2026-09", pending: 1100 },
];

describe("monthLineAhead", () => {
  it("counts everything filed before the month, and draws from DOL's month up to it", () => {
    const line = monthLineAhead(months, "2026-05", "2026-08");
    expect(line.ahead).toBe(1930);
    expect(line.earlier).toBe(30);
    expect(line.months.map((m) => m.month)).toEqual(["2026-05", "2026-06", "2026-07", "2026-08"]);
    expect(line.earlier + line.months.slice(0, -1).reduce((n, m) => n + m.pending, 0)).toBe(line.ahead);
  });
});
