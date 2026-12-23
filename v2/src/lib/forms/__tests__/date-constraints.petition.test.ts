/**
 * The I-140's dates on a case whose category needs no labor certification: no certification bounds its filing, even
 * one the case kept from before its category changed.
 */
import { describe, expect, it } from "vitest";

import { getI140DateConstraints } from "../date-constraints";

describe("getI140DateConstraints, a case with no PERM", () => {
  it("asks for no certification before the filing date, and sets no bound from a kept one", () => {
    const c = getI140DateConstraints({ ebCategory: "EB-2-NIW", eta9089CertificationDate: "2026-01-02", eta9089ExpirationDate: "2026-06-30" });
    expect(c.i140FilingDate.min).toBeUndefined();
    expect(c.i140FilingDate.hint).not.toMatch(/ETA 9089/);
    expect(getI140DateConstraints({ ebCategory: "EB-1A" }).i140FilingDate.hint).not.toMatch(/ETA 9089/);
  });

  it("keeps the certification's bounds on a case that needs one", () => {
    const c = getI140DateConstraints({ ebCategory: "EB-2", eta9089CertificationDate: "2026-01-02" });
    expect(c.i140FilingDate.min).toBe("2026-01-03");
    expect(getI140DateConstraints({}).i140FilingDate.hint).toMatch(/after the ETA 9089 certification\. Add the certification date/);
  });
});
