import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  fmtISODate,
  fmtISOShort,
  fmtTimestamp,
  fmtCurrency,
  computeWindowStatus,
} from "../case-detail-utils";

// FORMATTERS

describe("fmtISODate", () => {
  it.each([
    ["2024-06-15", "Jun 15, 2024"],
    ["2025-01-01", "Jan 1, 2025"],
    ["2023-12-31", "Dec 31, 2023"],
  ])("formats %s as %s", (input, expected) => {
    expect(fmtISODate(input)).toBe(expected);
  });

  it.each([null, undefined, ""])("returns em-dash for %s", (input) => {
    expect(fmtISODate(input as string | null | undefined)).toBe("-");
  });

  it("returns raw string for invalid date", () => {
    expect(fmtISODate("not-a-date")).toBe("not-a-date");
  });
});

describe("fmtISOShort", () => {
  it.each([
    ["2024-06-15", "Jun 15"],
    ["2025-01-01", "Jan 1"],
  ])("formats %s as %s", (input, expected) => {
    expect(fmtISOShort(input)).toBe(expected);
  });

  it.each([null, undefined, ""])("returns em-dash for %s", (input) => {
    expect(fmtISOShort(input as string | null | undefined)).toBe("-");
  });

  it("returns raw string for invalid date", () => {
    expect(fmtISOShort("garbage")).toBe("garbage");
  });
});

describe("fmtTimestamp", () => {
  it("formats a timestamp", () => {
    // Jan 15, 2025 in UTC
    const ts = new Date("2025-01-15T12:00:00Z").getTime();
    const result = fmtTimestamp(ts);
    expect(result).toContain("Jan");
    expect(result).toContain("15");
    expect(result).toContain("2025");
  });
});

describe("fmtCurrency", () => {
  it.each([
    [50000, "$50,000.00"],
    [0, "$0.00"],
    [1234567, "$1,234,567.00"],
    ["75000", "$75,000.00"],
    [120000.5, "$120,000.50"],
  ])("formats %s as %s", (input, expected) => {
    expect(fmtCurrency(input)).toBe(expected);
  });

  it("handles negative values", () => {
    expect(fmtCurrency(-1000)).toBe("-$1,000.00");
  });
});

// computeWindowStatus

describe("computeWindowStatus", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns null for null/undefined dates", () => {
    expect(computeWindowStatus(null, null)).toBeNull();
    expect(computeWindowStatus(undefined, "2025-01-01")).toBeNull();
    expect(computeWindowStatus("2025-01-01", undefined)).toBeNull();
  });

  it("counts the days until a window opens", () => {
    vi.setSystemTime(new Date(2025, 0, 1, 9, 0));
    expect(computeWindowStatus("2025-02-01", "2025-08-01")).toMatchObject({ chip: "Upcoming", days: 31, label: "until window opens" });
  });

  // 180 days from Jul 14 2026 through Jan 9 2027, both counted. Python: date(2026, 7, 14) + timedelta(179) == date(2027, 1, 9).
  it.each([
    ["the day it opens", new Date(2026, 6, 14, 9, 0), 1, 179],
    ["late in the evening, whole calendar days", new Date(2026, 11, 26, 23, 30), 166, 14],
    ["the afternoon of its last day, still open", new Date(2027, 0, 9, 15, 0), 180, 0],
  ])("counts today among the days used: %s", (_, now, used, left) => {
    vi.setSystemTime(now);
    expect(computeWindowStatus("2026-07-14", "2027-01-09")).toMatchObject({ chip: "Active", use: { used, left, total: 180, closes: "2027-01-09" } });
  });

  it("reads 'Expired' from the day after the last day", () => {
    vi.setSystemTime(new Date(2027, 0, 10, 0, 30));
    expect(computeWindowStatus("2026-07-14", "2027-01-09")).toMatchObject({ chip: "Expired", days: 1, label: "past expiration" });
  });

  it("never reads 'Expired' for a window whose filing is in, however long ago it closed", () => {
    // A case that filed its ETA 9089 inside the window had shown a red
    // "Expired, 82 days past expiration" on its own page (Oct 21 2026).
    vi.setSystemTime(new Date("2026-10-01T15:00:00Z"));
    const result = computeWindowStatus("2026-03-15", "2026-07-11", { filed: true, filedLabel: "ETA 9089 filed Apr 2, 2026" });
    expect(result).toMatchObject({ chip: "Filed", label: "ETA 9089 filed Apr 2, 2026" });
    expect(result).not.toHaveProperty("days");
  });

  it("reads 'Complete' once what the window was for is done, even past its end", () => {
    vi.setSystemTime(new Date("2025-09-01T00:00:00Z"));
    const past = computeWindowStatus("2025-01-01", "2025-06-30", { done: "Last step ended May 19, 2025" });
    expect(past).toMatchObject({ chip: "Complete", label: "Last step ended May 19, 2025" });
  });

  it("reads a one-day window as open all that day, and closed the next", () => {
    vi.setSystemTime(new Date(2025, 2, 15, 12, 0));
    expect(computeWindowStatus("2025-03-15", "2025-03-15")).toMatchObject({ chip: "Active", use: { used: 1, total: 1, left: 0 } });
    vi.setSystemTime(new Date(2025, 2, 16, 12, 0));
    expect(computeWindowStatus("2025-03-15", "2025-03-15")).toMatchObject({ chip: "Expired", days: 1 });
  });
});
