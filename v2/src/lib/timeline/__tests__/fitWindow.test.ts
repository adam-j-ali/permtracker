import { describe, expect, it } from "vitest";

import { caseDates, timelineStart } from "@/lib/timeline/fitWindow";

const NOW = new Date("2026-12-21T12:00:00");
const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

describe("the every-case chart's window", () => {
  it("stays centered on today when a date already falls inside", () => {
    expect(ym(timelineStart(NOW, 12, ["2026-09-01"]))).toBe("2026-06");
  });

  it("starts at the latest earlier date's month when nothing is inside, today still in view", () => {
    expect(ym(timelineStart(NOW, 12, ["2026-05-28", "2025-10-06"]))).toBe("2026-05");
  });

  it("keeps today in view rather than chase a date too old for the window", () => {
    expect(ym(timelineStart(NOW, 6, ["2025-01-10"]))).toBe("2026-09");
  });

  it("reads a case's own days and its requests' days", () => {
    expect(caseDates({ eta9089FilingDate: "2026-05-28", employerName: "x", rfeEntries: [{ receivedDate: "2026-02-01" }] }).sort()).toEqual([
      "2026-02-01",
      "2026-05-28",
    ]);
  });
});
