import { describe, expect, it } from "vitest";

import { TYPED_RECEIPT_PRIVACY_LINE, TYPED_RECEIPT_PRIVACY_LINE_OFF, TYPED_RECEIPT_STATUS_ENABLED } from "../src/typedReceipt";

// A typed receipt's status in a signed-in popup is on since the owner approved its privacy line word for word (Nov 30
// 2026), and the line ships with it. That the line names the limit Convex really holds each account to is held in
// src/lib/__tests__/extension-typed-receipt-line.test.ts (Convex's modules don't belong in the extension's type check).

describe("a typed receipt's status: the switch and its words", () => {
  it("is on, with the privacy line exactly as approved", () => {
    expect(TYPED_RECEIPT_STATUS_ENABLED).toBe(true);
    expect(TYPED_RECEIPT_PRIVACY_LINE).toBe(
      "Signed out, it's answered from the number itself and its block's figures. Signed in, the popup also shows the " +
        "last status our sample saw for it. The number then joins our sample's checks the way one typed on the receipt " +
        "lookup page does, with nothing tying it to your account. To hold each account to 50 receipt lookups a day, we " +
        "keep a count of them for 24 hours.",
    );
  });

  it("says plainly, while off, that a typed receipt isn't added to the sample's checks, and once on, that it is", () => {
    expect(TYPED_RECEIPT_PRIVACY_LINE_OFF).toContain("isn't added to our sample's checks");
    expect(TYPED_RECEIPT_PRIVACY_LINE).toContain("joins our sample's checks");
    expect(TYPED_RECEIPT_PRIVACY_LINE).toContain("nothing tying it to your account");
  });
});
