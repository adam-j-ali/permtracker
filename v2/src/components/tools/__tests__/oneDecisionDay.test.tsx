import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { statusDates, statusRecordRows, statusSourceLine } from "@/lib/statusDates";
import { seenInStatusSince, seenStatusMove, statusHistory } from "@/lib/statusHistory";
import { decisionStands, sameDecision, statusVerdict } from "@/lib/statusTone";
import { SeenDecision } from "../SeenDecision";
import { StatusHistory } from "../StatusHistory";

/**
 * One case page names one day for one decision: DOL's own where DOL gives one, else the day our check first saw it.
 * Both checks here ran on December 22, Eastern: one before 7 AM, one in the evening, already the 23rd in UTC.
 */
const CHECKS = { "5:54 AM": "2026-12-22T10:54:00Z", "8:10 PM": "2026-12-23T01:10:00Z" };
const fmt = (d: string) => `<${d}>`;

describe.each(Object.entries(CHECKS))("a decision first seen by the %s check", (_name, stamp) => {
  const events = [{ at: Date.parse(stamp), from: "IN PROCESS", to: "CERTIFIED" }];
  const row = { isFinal: true, statusSince: stamp, sinceFirstSeen: false, lastCheckedAt: stamp };
  const DAY = "2026-12-22";

  it("names the day the check ran in the sentence, the history, the source line, the record and the lists", () => {
    const seen = seenStatusMove(events, "CERTIFIED", "2026-09-03");
    expect(seen).toEqual({ day: DAY, from: "IN PROCESS" });
    expect(seenInStatusSince(events, "CERTIFIED")).toBe(DAY);
    expect(statusHistory(events).at(-1)?.since).toBe(DAY);
    expect(statusDates(row).since).toBe(DAY);
    expect(statusSourceLine(row, fmt)).toBe(`Our check first saw this status on <${DAY}>`);
    expect(statusRecordRows(row, fmt)).toEqual([{ label: "First seen in this status", value: `<${DAY}>` }]);
    expect(render(<SeenDecision status="CERTIFIED" seen={seen} />).container.textContent).toContain("on or just before December 22, 2026, when our daily check saw it");
  });

  it("gives way to DOL's own day everywhere once DOL prints it", () => {
    const dated = { ...row, decidedOn: "2026-12-18" };
    expect(statusDates(dated)).toEqual({ since: "2026-12-18", sinceOrEarlier: false, checked: null });
    expect(statusSourceLine(dated, fmt)).toBe("DOL's own date for this status is <2026-12-18>");
    expect(statusRecordRows(dated, fmt)).toEqual([{ label: "In this status since", value: "<2026-12-18>" }]);
    expect(statusHistory(events, null, { day: "2026-12-18", status: "Certified" }).at(-1)?.since).toBe("2026-12-18");
  });
});

describe("the history keeps every status", () => {
  it("shows two moves seen by one day's morning and evening checks, the first held less than a day", () => {
    const { container } = render(
      <StatusHistory
        events={[
          { at: Date.parse(CHECKS["5:54 AM"]), from: "RFI ISSUED", to: "ANALYST REVIEW" },
          { at: Date.parse(CHECKS["8:10 PM"]), from: "ANALYST REVIEW", to: "CERTIFIED" },
        ]}
      />,
    );
    const text = (container.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("Dec 22, 2026 Analyst Review Held for less than a day");
    expect(text).toContain("Dec 22, 2026 Certified (now)");
  });

  it("doesn't move a decision before the step it followed, or date another status by DOL's day", () => {
    const events = [
      { at: Date.parse("2026-12-10T18:00:00Z"), from: "ANALYST REVIEW", to: "RFI ISSUED" },
      { at: Date.parse(CHECKS["8:10 PM"]), from: "RFI ISSUED", to: "DENIED" },
    ];
    expect(statusHistory(events, null, { day: "2026-12-01", status: "Denied" }).at(-1)?.since).toBe("2026-12-22");
    expect(statusHistory(events, null, { day: "2026-12-18", status: "Certified" }).at(-1)?.since).toBe("2026-12-22");
  });
});

describe("which status DOL's file dates", () => {
  it("matches the file's wording to the live one's, and never a later status to an earlier decision", () => {
    expect(sameDecision("CERTIFIED", "Certified")).toBe(true);
    expect(sameDecision("FULL CERTIFICATION", "DETERMINATION ISSUED - CERTIFICATION")).toBe(true);
    expect(sameDecision("FULL CERTIFICATION", "Determination Issued - Certification (Expired)")).toBe(true);
    expect(sameDecision("DENIED", "DETERMINATION ISSUED - DENIED")).toBe(true);
    expect(sameDecision("CERTIFIED - WITHDRAWN", "Certified")).toBe(false);
    expect(sameDecision("CERTIFIED - EXPIRED", "Certified")).toBe(false);
    expect(sameDecision("REDETERMINATION", "DETERMINATION ISSUED")).toBe(false);
    expect(sameDecision("CERTIFIED", null)).toBe(false);
    // The decision itself still stands behind an expiry, never behind a reversal or a reopened case.
    expect(decisionStands("CERTIFIED - EXPIRED", "Certified")).toBe(true);
    expect(decisionStands("DENIED", "Certified")).toBe(false);
    expect(decisionStands("RECONSIDERATION", "Denied")).toBe(false);
  });
});

describe("the badge on a finished case", () => {
  it("carries DOL's own word in its colour", () => {
    expect(statusVerdict("CERTIFIED")).toEqual({ verdict: "Certified", direction: "good" });
    expect(statusVerdict("DENIED")).toEqual({ verdict: "Denied", direction: "bad" });
    expect(statusVerdict("WITHDRAWN")).toEqual({ verdict: "Withdrawn", direction: "withdrawn" });
    expect(statusVerdict("FULL CERTIFICATION")).toEqual({ verdict: "Full Certification", direction: "good" });
    expect(statusVerdict("DETERMINATION ISSUED")).toEqual({ verdict: "Determination Issued", direction: "good" });
  });
});
