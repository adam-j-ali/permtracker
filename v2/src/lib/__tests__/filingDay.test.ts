import { describe, expect, it } from "vitest";

import { DAY_PAGE_SIZE, dayView, filingDayOf, letterOf, sortsFor, type DayCase } from "../filingDay";

const c = (n: number, employer: string, status: string, final = false): DayCase => ({
  caseNumber: `G-100-26015-${String(n).padStart(6, "0")}`,
  status,
  employer,
  jobTitle: "Software Engineer",
  final,
});

const CASES: DayCase[] = [
  c(1, "Amazon.com Services LLC", "ANALYST REVIEW"),
  c(2, "Apple Inc.", "CERTIFIED", true),
  c(3, "Bloomberg L.P.", "ANALYST REVIEW"),
  c(4, "3M Company", "RFI ISSUED"),
  c(5, "amazon web services", "ANALYST REVIEW"),
];

describe("letterOf", () => {
  it("files a name under its first letter, a digit or symbol under #", () => {
    expect(letterOf("Amazon.com Services LLC")).toBe("A");
    expect(letterOf("amazon web services")).toBe("A");
    expect(letterOf("3M Company")).toBe("#");
    expect(letterOf("")).toBe("#");
  });
});

describe("dayView", () => {
  it("counts every status and letter over the whole day, whatever is picked", () => {
    // Act
    const v = dayView(CASES, { status: "CERTIFIED", letter: null, page: 1 });
    // Assert
    expect(v.statuses).toEqual([
      { status: "ANALYST REVIEW", n: 3 },
      { status: "CERTIFIED", n: 1 },
      { status: "RFI ISSUED", n: 1 },
    ]);
    expect(v.letters).toEqual([
      { letter: "#", n: 1 },
      { letter: "A", n: 3 },
      { letter: "B", n: 1 },
    ]);
  });

  it("filters by status and letter together", () => {
    const v = dayView(CASES, { status: "ANALYST REVIEW", letter: "A", page: 1 });
    expect(v.total).toBe(2);
    expect(v.rows.map((r) => r.employer).sort()).toEqual(["Amazon.com Services LLC", "amazon web services"]);
  });

  it("pages the list and keeps a page past the end on the last page", () => {
    // Arrange
    const many = Array.from({ length: DAY_PAGE_SIZE * 2 + 3 }, (_, i) => c(i, `Employer ${i}`, "ANALYST REVIEW"));
    // Act
    const last = dayView(many, { status: null, letter: null, page: 99 });
    // Assert
    expect(last.pageCount).toBe(3);
    expect(last.page).toBe(3);
    expect(last.rows).toHaveLength(3);
  });

  it("pages by the size it's given, and by its own when given none or nonsense", () => {
    const many = Array.from({ length: 23 }, (_, i) => c(i, `Employer ${i}`, "ANALYST REVIEW"));

    const tens = dayView(many, { status: null, letter: null, page: 3, per: 10 });
    expect(tens.pageCount).toBe(3);
    expect(tens.rows).toHaveLength(3);
    expect(dayView(many, { status: null, letter: null, page: 1, per: 0 }).rows).toHaveLength(Math.min(23, DAY_PAGE_SIZE));
    expect(dayView(many, { status: null, letter: null, page: 1 }).rows).toHaveLength(Math.min(23, DAY_PAGE_SIZE));
  });
});

describe("filingDayOf", () => {
  it("reads a real day from the month and day in the address", () => {
    expect(filingDayOf("2026-01", "15", "2026-10-28")).toBe("2026-01-15");
  });

  it("refuses a day that doesn't exist, a malformed one, or one after today", () => {
    expect(filingDayOf("2026-02", "30", "2026-10-28")).toBeNull();
    expect(filingDayOf("2026-01", "5", "2026-10-28")).toBeNull();
    expect(filingDayOf("2026-13", "01", "2026-10-28")).toBeNull();
    expect(filingDayOf("2026-11", "02", "2026-10-28")).toBeNull();
  });
});

describe("dayView, searched and sorted", () => {
  const rows: DayCase[] = [
    { ...c(7, "Bloomberg L.P.", "CERTIFIED", true), decided: "2026-05-01" },
    { ...c(8, "Amazon.com Services LLC", "ANALYST REVIEW"), jobTitle: "Data Scientist" },
    { ...c(9, "Apple Inc.", "CERTIFIED", true), decided: "2026-06-02" },
  ];

  it("finds every word in the case number, employer or job, whatever the punctuation", () => {
    expect(dayView(rows, { status: null, letter: null, page: 1, q: "amazon data" }).rows.map((r) => r.employer)).toEqual(["Amazon.com Services LLC"]);
    expect(dayView(rows, { status: null, letter: null, page: 1, q: "26015 000009" }).total).toBe(1);
    expect(dayView(rows, { status: null, letter: null, page: 1, q: "nobody" }).total).toBe(0);
  });

  it("orders by employer unless asked, and by the newest decision with undecided cases last", () => {
    expect(dayView(rows, { status: null, letter: null, page: 1 }).rows.map((r) => r.employer)).toEqual(["Amazon.com Services LLC", "Apple Inc.", "Bloomberg L.P."]);
    expect(dayView(rows, { status: null, letter: null, page: 1, sort: "decided" }).rows.map((r) => r.employer)).toEqual(["Apple Inc.", "Bloomberg L.P.", "Amazon.com Services LLC"]);
  });

  it("keeps the day's status and letter counts whatever is searched", () => {
    expect(dayView(rows, { status: null, letter: null, page: 1, q: "apple" }).statuses).toEqual([
      { status: "CERTIFIED", n: 2 },
      { status: "ANALYST REVIEW", n: 1 },
    ]);
  });
});

describe("each list offers the orders its rows can be put in", () => {
  const row = (caseNumber: string, employer: string, extra: Partial<DayCase> = {}): DayCase => ({
    caseNumber, status: "Certified", employer, jobTitle: "Engineer", final: true, ...extra,
  });

  it("a day's decisions sort by filing date both ways, and never offer a decided order they can't keep", () => {
    const decisions = [row("G-100-26001-000001", "Beta", { filedOn: "2025-03-01" }), row("G-100-26001-000002", "Alpha", { filedOn: "2025-05-09" }), row("G-100-26001-000003", "Gamma")];
    const keys = sortsFor(decisions).map((s) => s.key);
    expect(keys).toEqual(expect.arrayContaining(["filed", "filed-asc"]));
    expect(keys).not.toContain("decided");
    const order = (sort: "filed" | "filed-asc") => dayView(decisions, { status: null, letter: null, page: 1, sort }).rows.map((r) => r.employer);
    expect(order("filed")).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(order("filed-asc")).toEqual(["Beta", "Alpha", "Gamma"]);
  });

  it("a filing day's list offers the decided order and no filing order", () => {
    const filed = [row("G-100-26001-000004", "Beta", { decided: "2026-12-01" }), row("G-100-26001-000005", "Alpha")];
    const keys = sortsFor(filed).map((s) => s.key);
    expect(keys).toContain("decided");
    expect(keys).not.toContain("filed");
  });
});
