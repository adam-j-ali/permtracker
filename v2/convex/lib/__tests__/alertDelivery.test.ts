import { afterEach, describe, expect, it } from "vitest";

import { alertIdempotencyKey, sendsAtOnce, type AlertItem } from "../alertDelivery";

/**
 * Which alerts skip the day's one email. A case's own status change always goes at once. On a paid email plan
 * (EMAIL_DAILY_LIMIT above the free plan's 100) an employer's move, the queue reaching a person's month and a visa
 * bulletin's move go at once too; the free plan holds them for the address's one email of the day. Possible-PERM news
 * waits on either plan.
 */
describe("which alerts go at once", () => {
  afterEach(() => {
    delete process.env.EMAIL_DAILY_LIMIT;
  });

  it("sends a case's status change at once on either plan", () => {
    // Arrange, Act, Assert
    expect(sendsAtOnce({ kind: "case" })).toBe(true);
    process.env.EMAIL_DAILY_LIMIT = "1600";
    expect(sendsAtOnce({ kind: "case" })).toBe(true);
  });

  it("holds an employer's move for the day's one email on the free plan", () => {
    // Arrange: unset, and the free plan's own figure, both mean the free plan.
    // Act, Assert
    expect(sendsAtOnce({ kind: "employer" })).toBe(false);
    process.env.EMAIL_DAILY_LIMIT = "100";
    expect(sendsAtOnce({ kind: "employer" })).toBe(false);
  });

  it("sends an employer's move at once on a paid plan", () => {
    // Arrange
    process.env.EMAIL_DAILY_LIMIT = "1600";
    // Act, Assert
    expect(sendsAtOnce({ kind: "employer" })).toBe(true);
  });

  it("holds news of the same kind that says it waits", () => {
    process.env.EMAIL_DAILY_LIMIT = "1600";
    expect(sendsAtOnce({ kind: "employer", waits: true })).toBe(false);
  });

  it("sends the queue's month and the bulletin's move at once on a paid plan, and holds them on the free one", () => {
    // Arrange, Act, Assert: the free plan first, then the paid one.
    expect(sendsAtOnce({ kind: "queue" })).toBe(false);
    expect(sendsAtOnce({ kind: "bulletin" })).toBe(false);
    process.env.EMAIL_DAILY_LIMIT = "1600";
    expect(sendsAtOnce({ kind: "queue" })).toBe(true);
    expect(sendsAtOnce({ kind: "bulletin" })).toBe(true);
  });

  it("still gathers possible-PERM news on a paid plan", () => {
    // Arrange
    process.env.EMAIL_DAILY_LIMIT = "1600";
    // Act, Assert
    expect(sendsAtOnce({ kind: "match" })).toBe(false);
  });
});

describe("an alert's idempotency key", () => {
  const item = (over: Partial<AlertItem> = {}): AlertItem => ({
    email: "person@example.com",
    kind: "case",
    ref: "case:abc",
    subject: "Your PERM case is now CERTIFIED",
    text: "DOL's status for PERM case G-100-26125-868956 has changed.\n\nWas: ANALYST REVIEW\nNow: CERTIFIED",
    listUnsubscribe: "https://permtracker.app/x",
    summary: { title: "G-100-26125-868956", line: "ANALYST REVIEW to CERTIFIED", url: "https://permtracker.app/y" },
    ...over,
  });

  it("is the same for the same email, so a second try of it is one email at Resend", async () => {
    expect(await alertIdempotencyKey(item())).toBe(await alertIdempotencyKey(item()));
  });

  it("differs for any other email: another status, another follow, another address", async () => {
    const base = await alertIdempotencyKey(item());
    expect(await alertIdempotencyKey(item({ text: "Was: CERTIFIED\nNow: ANALYST REVIEW" }))).not.toBe(base);
    expect(await alertIdempotencyKey(item({ ref: "case:def" }))).not.toBe(base);
    expect(await alertIdempotencyKey(item({ email: "other@example.com" }))).not.toBe(base);
  });

  it("names its kind and stays inside Resend's 256 characters", async () => {
    const key = await alertIdempotencyKey(item({ kind: "block", text: "x".repeat(100_000) }));
    expect(key).toMatch(/^block-alert\/[0-9a-f]{64}$/);
    expect(key.length).toBeLessThanOrEqual(256);
  });
});
