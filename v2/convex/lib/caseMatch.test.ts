import { describe, expect, it } from "vitest";

import { dateWindow, employerLike, rankCandidates, type MatchRow } from "./caseMatch";

describe("employerLike", () => {
  it("drops form words and keeps a distinctive core", () => {
    expect(employerLike("Google LLC")).toBe("%google%");
    expect(employerLike("Test Tech Corp")).toBe("%test tech%");
    expect(employerLike("Fragomen, Del Rey, Bernsen & Loewy, LLP")).toBe("%fragomen del%");
  });

  it("refuses a name with no distinctive core, so it can't match the whole corpus", () => {
    expect(employerLike("A B Inc")).toBeNull(); // core "a b" -> "ab", under four letters
    expect(employerLike("The Co")).toBeNull(); // all form words
    expect(employerLike("   ")).toBeNull();
    expect(employerLike("LLC")).toBeNull();
  });
});

function row(caseNumber: string, filingDate: string | null, status = "ANALYST REVIEW"): MatchRow {
  return { caseNumber, status, employer: "ACME INC", jobTitle: "Engineer", filingDate };
}

describe("rankCandidates", () => {
  it("ranks by filing-date proximity and flags the lone close one", () => {
    const r = rankCandidates(
      [row("G-100-1", "2026-03-01"), row("G-100-2", "2026-01-15"), row("G-100-3", "2025-06-01")],
      "2026-01-20",
    );
    expect(r.candidates.map((c) => c.caseNumber)).toEqual(["G-100-2", "G-100-1", "G-100-3"]);
    expect(r.likely).toBe("G-100-2"); // only G-100-2 is within 14 days
  });

  it("names no single likely when several sit in the tight window", () => {
    const r = rankCandidates([row("G-100-1", "2026-01-18"), row("G-100-2", "2026-01-22")], "2026-01-20");
    expect(r.likely).toBeNull();
    expect(r.candidates).toHaveLength(2);
  });

  it("names no likely when the only candidate is far off", () => {
    expect(rankCandidates([row("G-100-1", "2025-01-01")], "2026-01-20").likely).toBeNull();
  });

  it("drops rows with no or unparseable filing date", () => {
    const r = rankCandidates([row("G-100-1", null), row("G-100-2", "2026-01-20")], "2026-01-20");
    expect(r.candidates.map((c) => c.caseNumber)).toEqual(["G-100-2"]);
    expect(r.likely).toBe("G-100-2");
  });

  it("breaks a tie in the tight window by the saved job title, when one case alone fits it", () => {
    const rows = [
      { ...row("G-100-1", "2026-01-20"), jobTitle: "Data Analyst" },
      { ...row("G-100-2", "2026-01-20"), jobTitle: "Senior Software Engineer, Payments" },
      { ...row("G-100-3", "2026-01-21"), jobTitle: "Mechanical Engineer" },
    ];
    const r = rankCandidates(rows, "2026-01-20", "software engineer");
    expect(r.likely).toBe("G-100-2");
    // The fitting case leads the ones filed the same day.
    expect(r.candidates[0]!.caseNumber).toBe("G-100-2");
  });

  it("names no likely when the job title fits several close cases, or none", () => {
    const rows = [
      { ...row("G-100-1", "2026-01-20"), jobTitle: "Software Engineer" },
      { ...row("G-100-2", "2026-01-21"), jobTitle: "Software Engineer II" },
    ];
    expect(rankCandidates(rows, "2026-01-20", "Software Engineer").likely).toBeNull();
    expect(rankCandidates(rows, "2026-01-20", "Accountant").likely).toBeNull();
    // A title of filler words alone breaks nothing.
    expect(rankCandidates(rows, "2026-01-20", "the of and").likely).toBeNull();
  });

  it("keeps the lone close case as likely whatever the job title says", () => {
    const r = rankCandidates([{ ...row("G-100-1", "2026-01-19"), jobTitle: "Accountant" }], "2026-01-20", "Software Engineer");
    expect(r.likely).toBe("G-100-1");
  });

  it("names no likely by the job title when the read was cut inside the tight window: another case may fit it too", () => {
    const same = (n: number, jobTitle: string): MatchRow => ({ caseNumber: `G-100-25002-${String(n).padStart(6, "0")}`, status: "Pending", employer: "Acme", jobTitle, filingDate: "2025-01-02" });
    const read = [same(1, "Data Engineer"), ...Array.from({ length: 59 }, (_, i) => same(i + 2, "Analyst"))];
    // All 60 filed the same day: the 61st, unread, may be a second data engineer's.
    expect(rankCandidates(read, "2025-01-02", "Data Engineer", { cut: true }).likely).toBeNull();
    // Its place in the list stays: the case whose title fits still leads.
    expect(rankCandidates(read, "2025-01-02", "Data Engineer", { cut: true }).candidates[0]!.caseNumber).toBe("G-100-25002-000001");
    expect(rankCandidates(read, "2025-01-02", "Data Engineer").likely).toBe("G-100-25002-000001");
  });

  it("still names the likely case when the cut fell past the tight window, since every close case was read", () => {
    const far = Array.from({ length: 59 }, (_, i): MatchRow => ({ caseNumber: `G-100-25040-${String(i).padStart(6, "0")}`, status: "Pending", employer: "Acme", jobTitle: "Analyst", filingDate: "2025-02-09" }));
    const close: MatchRow = { caseNumber: "G-100-25002-000001", status: "Pending", employer: "Acme", jobTitle: "Data Engineer", filingDate: "2025-01-02" };
    expect(rankCandidates([close, ...far], "2025-01-02", null, { cut: true }).likely).toBe("G-100-25002-000001");
  });

  it("returns no likely and no candidates for an empty set", () => {
    expect(rankCandidates([], "2026-01-20")).toEqual({ candidates: [], likely: null });
  });
});

describe("dateWindow", () => {
  it("spans the days either side of the filing date", () => {
    expect(dateWindow("2026-01-20", 45)).toEqual(["2025-12-06", "2026-03-06"]);
  });
});
