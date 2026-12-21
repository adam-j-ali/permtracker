import { format } from "date-fns";
import { describe, expect, it } from "vitest";

import { caseDates, openingWindow, timelineStart } from "@/lib/timeline/fitWindow";

const NOW = new Date("2026-12-21T12:00:00");
const ym = (d: Date) => format(d, "yyyy-MM");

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

  it("opens on every case's dates: the smallest range holding them and today, unless a range was picked", () => {
    const now = new Date("2026-12-21T12:00:00");
    // A family case filed Mar 2025 beside a PERM filed May 2026: 22 months to today, so 24, from March 2025.
    const fit = openingWindow(now, 12, ["2025-03-10", "2026-05-28"], false);
    expect(fit.months).toBe(24);
    expect(fit.start && ym(fit.start)).toBe("2025-03");
    // Everything already inside the saved, centered window: unchanged.
    expect(openingWindow(now, 12, ["2026-09-01"], false)).toEqual({ months: 12, start: null });
    // Picked on the page: the person's range.
    expect(openingWindow(now, 12, ["2025-03-10"], true)).toEqual({ months: 12, start: null });
  });
});
