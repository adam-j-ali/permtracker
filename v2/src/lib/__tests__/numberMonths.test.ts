import { describe, expect, it } from "vitest";

import { parseNumberMonths } from "@/lib/numberMonths";

const doc = JSON.stringify({ asOf: "2026-12-23", moved: [["2025-10", "2025-09", 499], ["2026-05", "2025-10", 160], ["2026-05", "2025-11", 200], ["2026-05", "2026-04", 58]] });

describe("parseNumberMonths", () => {
  it("says where a month's numbers are counted, the biggest month first", () => {
    expect(parseNumberMonths(doc, "2026-05")).toEqual({
      away: 418,
      awayTo: [{ month: "2025-11", n: 200 }, { month: "2025-10", n: 160 }, { month: "2026-04", n: 58 }],
    });
    expect(parseNumberMonths(doc, "2025-10")).toEqual({ away: 499, awayTo: [{ month: "2025-09", n: 499 }] });
  });

  it("is null for a month nothing splits, and for a document it can't read whole", () => {
    expect(parseNumberMonths(doc, "2026-08")).toBeNull();
    expect(parseNumberMonths("{", "2026-05")).toBeNull();
    expect(parseNumberMonths(JSON.stringify({ moved: [["2026-05", "2025-11", "many"]] }), "2026-05")).toBeNull();
  });
});
