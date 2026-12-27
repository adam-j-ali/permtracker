import { describe, expect, it } from "vitest";

import { h1bPetitionFees, type H1bPetition } from "@/lib/h1bPetitionFees";

/** Added up by hand from USCIS's fee schedule, edition 11/30/26, its H and L fee page and 8 CFR 106.1(f). */
describe("h1bPetitionFees", () => {
  const cases: [H1bPetition, number][] = [
    [{ size: "over-25", kind: "company", filing: "new" }, 780 + 600 + 1500 + 500],
    [{ size: "over-25", kind: "company", filing: "new", online: true }, 730 + 600 + 1500 + 500],
    [{ size: "over-25", kind: "company", filing: "new", mostlyVisaStaff: true }, 780 + 600 + 1500 + 500 + 4000],
    [{ size: "over-25", kind: "company", filing: "first-extension" }, 780 + 600 + 1500],
    [{ size: "over-25", kind: "company", filing: "later-extension" }, 780 + 600],
    [{ size: "over-25", kind: "company", filing: "later-extension", mostlyVisaStaff: true }, 780 + 600 + 4000],
    [{ size: "up-to-25", kind: "company", filing: "new" }, 460 + 300 + 750 + 500],
    [{ size: "up-to-25", kind: "company", filing: "new", online: true }, 460 + 300 + 750 + 500],
    // The $4,000 is for an employer of 50 or more.
    [{ size: "up-to-25", kind: "company", filing: "new", mostlyVisaStaff: true }, 460 + 300 + 750 + 500],
    [{ size: "up-to-25", kind: "company", filing: "later-extension" }, 460 + 300],
    [{ size: "over-25", kind: "nonprofit", filing: "new" }, 460 + 0 + 1500 + 500],
    [{ size: "up-to-25", kind: "nonprofit", filing: "new" }, 460 + 0 + 750 + 500],
    [{ size: "over-25", kind: "exempt", filing: "new" }, 460 + 0 + 0 + 500],
    [{ size: "over-25", kind: "exempt", filing: "first-extension" }, 460],
  ];
  it.each(cases)("%o: $%i", (petition, total) => {
    expect(h1bPetitionFees(petition).total).toBe(total);
  });
});
