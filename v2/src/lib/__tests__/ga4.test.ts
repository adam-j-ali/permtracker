import { describe, expect, it } from "vitest";

import { asksFirst, gaAddress } from "@/lib/ga4";
import { EXAMPLE_RECEIPT } from "@/lib/uscis/exampleReceipts";

describe("who is asked before Google Analytics sets a cookie", () => {
  it("asks in every EU country, the rest of the EEA, the UK and Switzerland", () => {
    for (const c of ["DE", "FR", "IE", "PL", "SE", "IS", "LI", "NO", "GB", "CH"]) expect(asksFirst(c)).toBe(true);
  });

  it("runs by default where the law doesn't ask first", () => {
    for (const c of ["US", "IN", "CA", "CN", "BR", "PH", "AU"]) expect(asksFirst(c)).toBe(false);
  });

  it("asks when the country can't be read, rather than guess", () => {
    for (const c of [null, "", "XX", "T1", "us", "USA"]) expect(asksFirst(c as string | null)).toBe(true);
  });
});

describe("the address Google is sent", () => {
  it("keeps the page and drops a receipt or case number from it", () => {
    const sent = gaAddress(`https://permtracker.app/uscis-case-status?receipt=${EXAMPLE_RECEIPT}&x=1`);
    expect(sent).toContain("/uscis-case-status");
    expect(sent).not.toContain(EXAMPLE_RECEIPT);
    expect(gaAddress("https://permtracker.app/perm-case-status?case=G-100-26045-123456")).not.toContain("26045-123456");
  });
});
