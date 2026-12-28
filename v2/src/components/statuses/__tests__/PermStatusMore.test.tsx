/**
 * What follows each PERM status on /perm-case-statuses, folded in from the guide that held it.
 *
 * Each assertion is a way the fold could lose or bend what the guide said: a status with nothing under it, the analyst
 * review share typed as an old figure instead of read live, a dated figure without its date, or the supervised
 * recruitment claim 20 CFR 656.21 doesn't make.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/content/DolNow", () => ({ DolNow: () => <span>DOL is working cases filed in May 2026.</span> }));

import { PermStatusMore, stageAges, STATUS_LIMITS } from "../PermStatusMore";

const text = (status: string, queue: { n: number; total: number } | null = null) => {
  const { container, unmount } = render(<>{PermStatusMore({ status, queue })}</>);
  const out = container.textContent || "";
  unmount();
  return out;
};

describe("PermStatusMore", () => {
  it("gives the analyst review share from the live counts, with DOL's own queue line", () => {
    const out = text("ANALYST REVIEW", { n: 90_000, total: 100_000 });
    expect(out).toContain("Of the 100,000 PERM cases waiting on a decision, 90,000 are here (90%).");
    expect(out).toContain("DOL is working cases filed in May 2026.");
  });

  it("leaves the share out when the census is missing, and never prints the Nov 1 figure in its place", () => {
    const out = text("ANALYST REVIEW", null);
    expect(out).toContain("Nothing has been asked of the employer.");
    expect(out).not.toMatch(/waiting on a decision/);
    expect(out).not.toContain("80,233");
  });

  it("keeps what DOL does about an RFI in practice and how RFIs have ended, each figure with its day", () => {
    const out = text("RFI ISSUED");
    expect(out).toContain("In practice DOL gives 30 days, as OFLC said at a stakeholder session on September 27, 2024");
    expect(out).toContain("Go by the date printed on the letter.");
    expect(out).toContain("by November 1, 2026, 85% were certified, 2,452 of 2,882");
  });

  it("names both supervised recruitment clocks and makes no claim the regulation doesn't", () => {
    const out = text("SUPERVISED RECRUITMENT");
    expect(out).toContain("the recruitment report within 30 days of the Certifying Officer asking for it");
    expect(out).not.toMatch(/is a denial/);
  });

  it("says what an audit letter asks for and that DOL stopped printing an audit figure", () => {
    const out = text("PENDING AUDIT RESPONSE");
    expect(out).toContain("the reason each U.S. applicant was rejected");
    expect(out).toContain("until October 31, 2026, and prints no audit figure now");
  });

  it("keeps the one-employer fact about cases on hold, dated", () => {
    expect(text("APPLICATION ON HOLD")).toContain("On November 1, 2026, 1,831 of the 2,880 cases on hold belonged to one employer");
  });

  it("adds nothing to a status the entry already covers in full", () => {
    expect(text("WITHDRAWN")).toBe("");
  });
});

describe("the stage ages and the limits", () => {
  it("draws the census's rows in the ladder's order, dated by the newest check", () => {
    const stage = (status: string, seenTo: string, median: number | null) => ({
      status,
      cases: 100,
      employerNames: 1,
      topEmployer: null,
      topEmployerCases: 0,
      seenFrom: seenTo,
      seenTo,
      ageBand: median === null ? null : { p10: 1, median, p90: 900, n: 100 },
    });
    const ages = stageAges([
      stage("RFI ISSUED", "2026-12-27", 270),
      stage("IN PROCESS", "2026-12-28", 5),
      stage("ANALYST REVIEW", "2026-12-26", 110),
      stage("NORD ISSUED", "2026-12-27", null),
    ]);
    expect(ages.rows.map((r) => [r.label, r.median])).toEqual([
      ["Analyst review", 110],
      ["RFI issued", 270],
    ]);
    expect(ages.day).toBe("2026-12-27");
  });

  it("points at the table the reader can see", () => {
    expect(STATUS_LIMITS.join(" ")).toContain("This page's age table shows where a status appears.");
  });

  it("renders without a status it doesn't know", () => {
    render(<>{PermStatusMore({ status: "SOMETHING NEW", queue: null })}</>);
    expect(screen.queryByText(/./)).toBeNull();
  });
});
