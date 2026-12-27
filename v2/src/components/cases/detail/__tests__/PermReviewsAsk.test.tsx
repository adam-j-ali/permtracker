/** The question before a PERM's audit, reconsideration and appeal days count: only on a case holding one, and only while it may still be asked. */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const account = vi.hoisted(() => ({ mine: [] as { use: string; on: boolean; ask: boolean }[] }));
vi.mock("convex/react", () => ({ useQuery: () => account.mine, useMutation: () => vi.fn() }));

import { PermReviewsAsk } from "../PermReviewsAsk";

const asked = (caseData: Parameters<typeof PermReviewsAsk>[0]["caseData"]) => {
  const { unmount } = render(<PermReviewsAsk caseData={caseData} />);
  const there = screen.queryByRole("group", { name: "Count your audit and appeal days in the public wait times?" }) !== null;
  unmount();
  return there;
};
beforeEach(() => {
  account.mine = [{ use: "permReviews", on: false, ask: true }];
});

describe("PermReviewsAsk", () => {
  it("asks on a case holding one of the days, never on a sample, a relative's copy or a case with none", () => {
    expect(asked({ eta9089AuditResponseDate: "2026-03-01" })).toBe(true);
    expect(asked({ eta9089BalcaRequestDate: "2026-03-01" })).toBe(true);
    expect(asked({})).toBe(false);
    expect(asked({ eta9089AuditResponseDate: "2026-03-01", isSample: true })).toBe(false);
    expect(asked({ eta9089AuditResponseDate: "2026-03-01", derivative: true })).toBe(false);
  });

  it("asks nothing after an answer, or of an account whose cases don't count", () => {
    account.mine = [{ use: "permReviews", on: false, ask: false }];
    expect(asked({ eta9089AuditResponseDate: "2026-03-01" })).toBe(false);
    account.mine = [];
    expect(asked({ eta9089AuditResponseDate: "2026-03-01" })).toBe(false);
  });
});
