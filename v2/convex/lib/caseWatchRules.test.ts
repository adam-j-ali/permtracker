/** The one rule every DOL case watch follows (convex/lib/caseWatchRules.ts). */
import { describe, expect, it } from "vitest";

import { WATCH_AFTER_DECISION_MS, caseWatchStep, decisionEnds, isLapse, keepsLookingForPerm } from "./caseWatchRules";

const PERM = "G-100-26100-111111";
const WAGE = "P-100-26118-846661";

const NOW = Date.UTC(2026, 11, 7, 12);

describe("caseWatchStep", () => {
  it("takes a first status silently, and tells a move", () => {
    expect(caseWatchStep({}, { status: "ANALYST REVIEW", isFinal: false }, NOW)).toBe("seed");
    expect(caseWatchStep({ lastSeenStatus: "ANALYST REVIEW" }, { status: "CERTIFIED", isFinal: true }, NOW)).toBe("tell");
    expect(caseWatchStep({ lastSeenStatus: "ANALYST REVIEW" }, { status: "ANALYST REVIEW", isFinal: false }, NOW)).toBe("same");
  });

  it("starts a decided case's year, keeps watching through it, and ends it after", () => {
    expect(caseWatchStep({ lastSeenStatus: "DENIED" }, { status: "DENIED", isFinal: true }, NOW)).toBe("decide");
    expect(caseWatchStep({ lastSeenStatus: "DENIED", decidedAt: NOW - 30 * 86_400_000 }, { status: "DENIED", isFinal: true }, NOW)).toBe("same");
    expect(caseWatchStep({ lastSeenStatus: "DENIED", decidedAt: NOW - WATCH_AFTER_DECISION_MS - 1 }, { status: "DENIED", isFinal: true }, NOW)).toBe("retire");
    // A decided case that moves again (an appeal) is told, year or no year.
    expect(caseWatchStep({ lastSeenStatus: "DENIED", decidedAt: NOW - 30 * 86_400_000 }, { status: "ANALYST REVIEW", isFinal: false }, NOW)).toBe("tell");
  });

  it("records a certification lapsing on its own clock without telling it", () => {
    expect(isLapse("CERTIFIED", "CERTIFIED - EXPIRED")).toBe(true);
    expect(caseWatchStep({ lastSeenStatus: "CERTIFIED", decidedAt: NOW }, { status: "CERTIFIED - EXPIRED", isFinal: true }, NOW)).toBe("lapse");
    expect(caseWatchStep({ lastSeenStatus: "DENIED" }, { status: "CERTIFIED - EXPIRED", isFinal: true }, NOW)).toBe("tell");
  });
});

describe("how long each channel watches a decided case", () => {
  it("is what the Privacy Policy says for that channel", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { CASE_LIFETIME } = await import("./caseWatchRules");
    const policy = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8").replace(/\s+/g, " ");
    // Email: the case alerts section. Browser notifications: Section 10. Telegram: its own paragraph.
    expect(policy.includes("A case alert keeps watching for a year after DOL decides the case")).toBe(CASE_LIFETIME.email === "year");
    expect(policy.includes("A case notification also stops when DOL decides the case")).toBe(CASE_LIFETIME.push === "decision");
    expect(policy.includes("A case&apos;s alerts stop when DOL decides the case")).toBe(CASE_LIFETIME.telegram === "decision");
  });

  it("ends a row a year-long watch kept open, once its channel stops at the decision", () => {
    expect(caseWatchStep({ lastSeenStatus: "DENIED", decidedAt: NOW - 3_600_000 }, { status: "DENIED", isFinal: true }, NOW, "decision")).toBe("retire");
    expect(caseWatchStep({ lastSeenStatus: "CERTIFIED" }, { status: "CERTIFIED - EXPIRED", isFinal: true }, NOW, "decision")).toBe("lapse");
  });

  it("ends a follow made on a case DOL had already decided at the next check, with nothing to tell", () => {
    // First sight of a decided case: nothing to tell, so the check that first reads it ends it.
    expect(caseWatchStep({ caseNumber: PERM }, { status: "CERTIFIED", isFinal: true }, NOW, "decision")).toBe("retire");
    // Seeded decided before this rule (no year started): ended at the next check too.
    expect(caseWatchStep({ caseNumber: PERM, lastSeenStatus: "DENIED" }, { status: "DENIED", isFinal: true }, NOW, "decision")).toBe("retire");
    // A pending case is seeded as ever, and the email's year-long watch is untouched.
    expect(caseWatchStep({ caseNumber: PERM }, { status: "ANALYST REVIEW", isFinal: false }, NOW, "decision")).toBe("seed");
    expect(caseWatchStep({ caseNumber: PERM }, { status: "CERTIFIED", isFinal: true }, NOW, "year")).toBe("seed");
  });
});

describe("a wage request DOL has issued, on a channel that stops at the decision", () => {
  it("is a PERM job's wage request whose status is an issued wage", () => {
    expect(keepsLookingForPerm(WAGE, "DETERMINATION ISSUED")).toBe(true);
    expect(keepsLookingForPerm(WAGE, "REDETERMINATION MODIFIED")).toBe(true);
    expect(keepsLookingForPerm(WAGE, "WITHDRAWN")).toBe(false);
    expect(keepsLookingForPerm(WAGE, "IN PROCESS")).toBe(false);
    expect(keepsLookingForPerm(PERM, "CERTIFIED")).toBe(false);
    expect(keepsLookingForPerm(undefined, "DETERMINATION ISSUED")).toBe(false);
    expect(keepsLookingForPerm(WAGE, undefined)).toBe(false);
  });

  it("stays open after its decision is told, to look for the PERM that may follow it; anything else decided ends", () => {
    expect(decisionEnds("decision", WAGE, "DETERMINATION ISSUED", true)).toBe(false);
    expect(decisionEnds("decision", WAGE, "WITHDRAWN", true)).toBe(true);
    expect(decisionEnds("decision", PERM, "CERTIFIED", true)).toBe(true);
    expect(decisionEnds("decision", PERM, "ANALYST REVIEW", false)).toBe(false);
    expect(decisionEnds("year", PERM, "CERTIFIED", true)).toBe(false);
  });

  it("belongs to the match sweep once issued: no status alert after the decision, and no retiring here", () => {
    const issued = { caseNumber: WAGE, lastSeenStatus: "DETERMINATION ISSUED" };
    expect(caseWatchStep(issued, { status: "DETERMINATION ISSUED", isFinal: true }, NOW, "decision")).toBe("match");
    expect(caseWatchStep(issued, { status: "REDETERMINATION REQUESTED", isFinal: false }, NOW, "decision")).toBe("match");
    // A follow made after DOL issued it is seeded, so the match sweep takes it on (and ends it past its window).
    expect(caseWatchStep({ caseNumber: WAGE }, { status: "DETERMINATION ISSUED", isFinal: true }, NOW, "decision")).toBe("seed");
    // A wage request withdrawn, or one still pending, follows the case rules.
    expect(caseWatchStep({ caseNumber: WAGE }, { status: "WITHDRAWN", isFinal: true }, NOW, "decision")).toBe("retire");
    expect(caseWatchStep({ caseNumber: WAGE, lastSeenStatus: "IN PROCESS" }, { status: "DETERMINATION ISSUED", isFinal: true }, NOW, "decision")).toBe("tell");
    // The email's year-long watch has its own match sweep and keeps the case rules.
    expect(caseWatchStep(issued, { status: "DETERMINATION ISSUED", isFinal: true }, NOW, "year")).toBe("decide");
  });
});
