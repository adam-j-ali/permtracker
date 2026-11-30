import { describe, expect, it } from "vitest";

import { findCohort, parsePdPartial, parsePdPick, parsePriorityDateView, pdHref, pdIndex, pdSearch, showsFigure } from "@/lib/priorityDateCohorts";

const step = (id: string, n: number, over: Record<string, unknown> = {}) => ({ id, n, median: null, p25: null, p75: null, medianMonth: null, ...over });
const cohort = (category: string, country: string, month: string, people = 6) => ({
  category,
  country,
  month,
  people,
  steps: [step("filed", 6, { medianMonth: "2026-05" }), step("ead", 5, { median: 98, p25: 97, p75: 99 }), step("ap", 0), step("interview", 0), step("gc", 0)],
  newest: [{ month: "2026-08", step: "ead", count: 5 }],
});
const BODY = JSON.stringify({
  today: "2026-11-29",
  floor: 5,
  steps: [
    { id: "filed", label: "I-485 filed" },
    { id: "ead", label: "Work permit" },
    { id: "ap", label: "Travel document" },
    { id: "interview", label: "Interview" },
    { id: "gc", label: "Green card" },
  ],
  cohorts: [cohort("EB-2", "India", "2024-11"), cohort("EB-2", "India", "2024-12", 1), cohort("EB-3", "Rest of world", "2023-04")],
});

describe("people with your priority date", () => {
  it("reads the build's stored view, and nothing that isn't one", () => {
    const view = parsePriorityDateView(BODY)!;
    expect(view.cohorts).toHaveLength(3);
    expect(view.cohorts[0]!.steps[1]).toEqual({ id: "ead", n: 5, median: 98, p25: 97, p75: 99, medianMonth: null });
    expect(parsePriorityDateView(null)).toBeNull();
    expect(parsePriorityDateView("not json")).toBeNull();
    expect(parsePriorityDateView(JSON.stringify({ today: "x" }))).toBeNull();
    // A line with a bad month is dropped, the rest kept.
    const bad = JSON.parse(BODY);
    bad.cohorts.push({ ...cohort("EB-1", "India", "2024-13") });
    expect(parsePriorityDateView(JSON.stringify(bad))!.cohorts).toHaveLength(3);
  });

  it("lists each line's months newest first, for the pickers", () => {
    const index = pdIndex(parsePriorityDateView(BODY)!);
    expect(index.lines).toEqual([
      { category: "EB-2", country: "India", months: ["2024-12", "2024-11"] },
      { category: "EB-3", country: "Rest of world", months: ["2023-04"] },
    ]);
    // The index carries no one's figures.
    expect(JSON.stringify(index)).not.toContain("98");
  });

  it("finds one line by its pick, and shares it by its address", () => {
    const view = parsePriorityDateView(BODY)!;
    const pick = { category: "EB-2", country: "India", month: "2024-11" };
    expect(findCohort(view, pick)?.people).toBe(6);
    expect(findCohort(view, { ...pick, month: "2020-01" })).toBeNull();
    expect(pdSearch(pick)).toBe("?category=EB-2&country=India&month=2024-11");
    expect(parsePdPick(pdSearch(pick))).toEqual(pick);
    expect(parsePdPick("?category=EB-2 with a national interest waiver&country=Rest of world&month=2025-01")).toEqual({
      category: "EB-2 with a national interest waiver",
      country: "Rest of world",
      month: "2025-01",
    });
  });

  it("links from a bulletin line with its category and country, and reads that partial pick back", () => {
    expect(pdHref("EB2", "india")).toBe("/green-card-timelines?category=EB-2&country=India#your-date");
    expect(pdHref("EW3", "worldwide")).toBe("/green-card-timelines?category=EB-3+other+workers&country=Rest+of+world#your-date");
    expect(pdHref("EB5", "india")).toBe("/green-card-timelines#your-date");
    expect(pdHref()).toBe("/green-card-timelines#your-date");
    expect(parsePdPartial("?category=EB-2&country=India")).toEqual({ category: "EB-2", country: "India" });
    expect(parsePdPartial("?category=EB-2")).toEqual({ category: "EB-2" });
    expect(parsePdPartial("")).toEqual({});
  });

  it("refuses an incomplete or oversized pick", () => {
    expect(parsePdPick("")).toBeNull();
    expect(parsePdPick("?category=EB-2&country=India")).toBeNull();
    expect(parsePdPick("?category=EB-2&country=India&month=2024-13")).toBeNull();
    expect(parsePdPick(`?category=${"x".repeat(61)}&country=India&month=2024-11`)).toBeNull();
  });

  it("shows a share and days only from the floor of people, a count below it", () => {
    expect(showsFigure(5, 5)).toBe(true);
    expect(showsFigure(4, 5)).toBe(false);
  });
});
