/** The one rule every DOL case watch follows (convex/lib/caseWatchRules.ts). */
import { describe, expect, it } from "vitest";

import { WATCH_AFTER_DECISION_MS, caseWatchStep, isLapse } from "./caseWatchRules";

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
    expect(caseWatchStep({ lastSeenStatus: "DENIED" }, { status: "DENIED", isFinal: true }, NOW, "decision")).toBe("same");
    expect(caseWatchStep({ lastSeenStatus: "CERTIFIED" }, { status: "CERTIFIED - EXPIRED", isFinal: true }, NOW, "decision")).toBe("lapse");
  });
});
