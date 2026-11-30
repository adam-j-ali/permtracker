import { describe, expect, it } from "vitest";

import { EXTENSION_RECEIPTS_PER_ACCOUNT } from "@convex/lib/alertBudgets";
import { MS_PER_DAY } from "@convex/lib/time";

import { TYPED_RECEIPT_PRIVACY_LINE } from "../../../extension/src/typedReceipt";

// The extension's privacy line for a typed receipt's status (extension/src/typedReceipt.ts) names a daily limit and
// how long the count is kept. Both must be what Convex really does (convex/lib/alertBudgets.ts), or the line is false.

describe("the typed receipt privacy line", () => {
  it("names the daily limit Convex holds each account to, and the 24 hours the count is kept", () => {
    expect(TYPED_RECEIPT_PRIVACY_LINE).toContain(`${EXTENSION_RECEIPTS_PER_ACCOUNT.limit} receipt lookups a day`);
    expect(EXTENSION_RECEIPTS_PER_ACCOUNT.windowMs).toBe(MS_PER_DAY);
    expect(TYPED_RECEIPT_PRIVACY_LINE).toContain("for 24 hours");
  });
});
