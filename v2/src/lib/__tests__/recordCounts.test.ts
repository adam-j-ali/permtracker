import { describe, expect, it } from "vitest";

import { deriveRecordCounts, type RecordDocs } from "../recordCounts";

const docs: RecordDocs = {
  casesMeta: JSON.stringify({ totalCases: 373939, lastDecisionDate: "2026-06-30" }),
  liveRemainder: JSON.stringify({ total: 140276, pending: 96578, asOf: "2026-09-07T19:55:13Z" }),
  sweepCoverage: JSON.stringify({ finishedOn: "2026-09-07", mode: "pending" }),
  pwSummary: JSON.stringify({ rows: 634638, latestDecision: "2026-06-30" }),
  lcaSummary: JSON.stringify({ rows: 437496, latestDecision: "2026-06-30" }),
  lcaHistorySummary: null,
  bulletinCount: 84,
  bulletinLatest: "2026-09",
};

describe("deriveRecordCounts", () => {
  it("prints five dated figures, each with the date its own document carries", () => {
    const figures = deriveRecordCounts(docs);
    expect(figures.map((f) => [f.value, f.asOf, f.asOfKind])).toEqual([
      [373939, "2026-06-30", "through"],
      [96578, "2026-09-07", "checked"],
      [634638, "2026-06-30", "through"],
      [437496, "2026-06-30", "through"],
      [84, "2026-09", "newest"],
    ]);
    expect(new Set(figures.map((f) => f.href)).size).toBe(5);
  });

  it("adds the steps after PERM, each with its own date: the USCIS sample, USCIS's I-485 inventory, field offices, consulates and timelines", () => {
    // Dec 2 2026: the homepage's record named DOL's files and the bulletin only, months after the rest arrived.
    const figures = deriveRecordCounts({
      ...docs,
      uscisSample: JSON.stringify({ as_of: "2026-12-02", cases: 13390858, made_at: "2026-12-02T01:52:35-05:00" }),
      i485Inventory: { asOf: "2026-11-09", total: 299810 },
      fieldOffices: { offices: 88, quarterEnd: "2026-06-30" },
      consulates: { posts: 142, asOf: "2026-11-30" },
      timelines: { people: 4821, builtOn: "2026-12-02" },
    });
    expect(figures.slice(5).map((f) => [f.href, f.value, f.asOf, f.asOfKind])).toEqual([
      ["/uscis-receipt-blocks", 13390858, "2026-12-02", "checked"],
      ["/tools/i485-queue-position", 299810, "2026-11-09", "asOf"],
      ["/i485-by-field-office", 88, "2026-06-30", "through"],
      ["/consular-posts", 142, "2026-11-30", "asOf"],
      ["/green-card-timelines", 4821, "2026-12-02", "updated"],
    ]);
    expect(figures.map((f) => f.label).slice(5)).toEqual([
      "USCIS receipts checked in our daily sample",
      "Employment-based I-485s in USCIS's list by country and category",
      "USCIS offices with I-485 counts",
      "Consulates with State's interview figures",
      "Green card timelines people reported",
    ]);
  });

  it("counts DOL's older PERM files with the newer ones, dated by the newer, as the LCA row does", () => {
    const [perm] = deriveRecordCounts({ ...docs, permHistoryCases: 1389183 });
    expect([perm!.value, perm!.asOf]).toEqual([373939 + 1389183, "2026-06-30"]);
    expect(deriveRecordCounts({ ...docs, permHistoryCases: null })[0]!.value).toBe(373939);
  });

  it("leaves out a later step whose record is missing, empty or undated", () => {
    const hrefs = deriveRecordCounts({
      ...docs,
      uscisSample: "{not json",
      i485Inventory: { asOf: "", total: 299810 },
      fieldOffices: { offices: 0, quarterEnd: "2026-06-30" },
      consulates: { posts: 142, asOf: null },
      timelines: null,
    }).map((f) => f.href);
    expect(hrefs).toHaveLength(5);
  });

  it("counts the FY2008 to FY2019 LCA files with the newer ones, dated by the newer", () => {
    // Nov 20 2026: the homepage printed 3,754,961 (FY2020 on) while the older files held 5,839,865 more.
    const lca = deriveRecordCounts({
      ...docs,
      lcaSummary: JSON.stringify({ rows: 3754961, latestDecision: "2026-06-30" }),
      lcaHistorySummary: JSON.stringify({ rows: 5839865, latestDecision: "2019-09-30" }),
    }).find((f) => f.href === "/lca-cases");
    expect(lca).toMatchObject({ value: 9594826, asOf: "2026-06-30" });
  });

  it("dates the pending count by the SWEEP, not by the remainder doc's own stamp", () => {
    const [, pending] = deriveRecordCounts({ ...docs, sweepCoverage: JSON.stringify({ finishedOn: "2026-09-05" }) });
    expect(pending?.asOf).toBe("2026-09-05");
  });

  it("counts pending at DOL from DOL's own census, the remainder only while the census is missing", () => {
    const census = JSON.stringify({ pendingTotal: 96781, stages: [] });
    const pick = (d: typeof docs & { reviewStages?: string | null }) =>
      deriveRecordCounts(d).find((f) => f.href === "/perm-case-status")?.value;
    expect(pick({ ...docs, reviewStages: census })).toBe(96781);
    expect(pick({ ...docs, reviewStages: null })).toBe(96578);
    expect(pick({ ...docs, reviewStages: "{not json" })).toBe(96578);
  });

  it("leaves a figure out when its document is missing, malformed, or undated", () => {
    expect(deriveRecordCounts({ ...docs, casesMeta: null }).map((f) => f.href)).not.toContain("/case-search");
    expect(deriveRecordCounts({ ...docs, pwSummary: "{not json" }).map((f) => f.href)).not.toContain("/pwd-cases");
    expect(deriveRecordCounts({ ...docs, lcaSummary: JSON.stringify({ rows: 10 }) }).map((f) => f.href)).not.toContain("/lca-cases");
    // A pending count with no sweep date is a number with no "when": withheld.
    expect(deriveRecordCounts({ ...docs, sweepCoverage: null }).map((f) => f.href)).not.toContain("/perm-case-status");
    expect(deriveRecordCounts({ ...docs, bulletinCount: 0 }).map((f) => f.href)).not.toContain("/visa-bulletin");
  });

  it("returns nothing at all when nothing is held", () => {
    expect(
      deriveRecordCounts({ casesMeta: null, liveRemainder: null, sweepCoverage: null, pwSummary: null, lcaSummary: null, bulletinCount: null, bulletinLatest: null }),
    ).toEqual([]);
  });
});
