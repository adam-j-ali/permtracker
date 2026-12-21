import { describe, expect, it } from "vitest";

import { cutoffLine } from "@/lib/greenCard/pictures";

const reading = (history: { month: string; cell: string | null }[]) =>
  ({ priorityDate: "2026-05-28", history }) as unknown as Parameters<typeof cutoffLine>[0];

describe("the cutoff as a line", () => {
  it("draws each dated month and says how far the cutoff moved, skipping Current and Unavailable", () => {
    const line = cutoffLine(reading([
      { month: "2025-01", cell: "01NOV12" },
      { month: "2025-02", cell: "U" },
      { month: "2025-03", cell: "C" },
      { month: "2026-12", cell: "22JAN14" },
    ]))!;
    expect(line.points.map((p) => p.cutoff)).toEqual(["2012-11-01", "2014-01-22"]);
    expect(line.points[1]!.value).toBeGreaterThan(line.points[0]!.value);
    expect(line.words).toBe("The cutoff moved forward 15 months since January 2025: from Nov 1, 2012 to Jan 22, 2014.");
  });

  it("says when the cutoff went back, and draws nothing from one dated month", () => {
    expect(cutoffLine(reading([{ month: "2025-01", cell: "01JAN15" }, { month: "2025-06", cell: "01JAN14" }]))!.words).toContain("moved back 12 months");
    expect(cutoffLine(reading([{ month: "2025-01", cell: "01JAN15" }, { month: "2025-02", cell: "U" }]))).toBeNull();
  });
});
