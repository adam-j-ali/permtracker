import { describe, expect, it } from "vitest";

import { TYPED_RECEIPT_PRIVACY_LINE, TYPED_RECEIPT_PRIVACY_LINE_OFF, TYPED_RECEIPT_STATUS_ENABLED } from "../src/typedReceipt";

// A typed receipt's status in a signed-in popup ships off until the owner approves the privacy line. That the line
// names the limit Convex really holds each account to is held in src/lib/__tests__/extension-typed-receipt-line.test.ts
// (Convex's modules don't belong in the extension's own type check).

describe("a typed receipt's status: the switch and its words", () => {
  it("ships off: the status waits for the owner's yes to its privacy line", () => {
    expect(TYPED_RECEIPT_STATUS_ENABLED).toBe(false);
  });

  it("says plainly, while off, that a typed receipt isn't added to the sample's checks, and once on, that it is", () => {
    expect(TYPED_RECEIPT_PRIVACY_LINE_OFF).toContain("isn't added to our sample's checks");
    expect(TYPED_RECEIPT_PRIVACY_LINE).toContain("joins our sample's checks");
    expect(TYPED_RECEIPT_PRIVACY_LINE).toContain("nothing tying it to your account");
  });
});
