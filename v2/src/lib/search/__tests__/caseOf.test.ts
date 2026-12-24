import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { caseOf } from "../caseOf";

type Row = Parameters<typeof caseOf>[0];
const row = (program: string, case_number: string) =>
  ({ program, case_number, status: "APPROVED", status_group: "approved", filed_on: "2026-05-01", decided_on: null, decided_seen: 0, sources: program }) as unknown as Row;

describe("a reported case's answer", () => {
  it("never carries the post it came from, in any field, and each row still has its own key", () => {
    const got = [row("report", "report:reddit:abc123"), row("report", "report:discord:k1-42:77")].map(caseOf);
    expect(JSON.stringify(got)).not.toMatch(/reddit|discord|abc123|:77/);
    expect(new Set(got.map((c) => c.caseNumber)).size).toBe(2);
  });

  it("leaves a government number as it is", () => {
    expect(caseOf(row("perm", "G-100-26045-123456")).caseNumber).toBe("G-100-26045-123456");
  });
});

describe("a certified PERM's last day to file the I-140", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T17:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());
  const perm = (over: object) => caseOf({ ...row("perm", "G-100-26045-123456"), status: "Certified", decided_on: "2026-09-30", ...over } as Row).i140By;

  it("counts 180 calendar days with the decision day as the first, and still shows on the day itself", () => {
    expect(perm({})).toBe("2027-03-28");
    expect(perm({ decided_on: "2026-06-28" })).toBe("2026-12-24");
    expect(perm({ decided_on: "2026-06-27" })).toBeUndefined();
  });

  it("gives none on a day only our check saw, on another status or another program", () => {
    expect(perm({ decided_seen: 1 })).toBeUndefined();
    expect(perm({ status: "Denied" })).toBeUndefined();
    expect(perm({ program: "lca" })).toBeUndefined();
  });
});
