/**
 * A block's employment-based I-485s (plan N27 L): shown as an estimate only where the I-485J pairing holds, with each
 * share's range and the caveats; elsewhere the plain sentence that the status page gives no basis, and USCIS's own split.
 */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { EbSplit } from "@/lib/uscisEbSplit";

import { BlockEbSplit } from "../BlockEbSplit";

const held: EbSplit = {
  i485: 14086,
  filedWithJ: 715,
  paired: 388,
  chance: 0.0895,
  holds: true,
  estPaired: 356,
  approved: { count: 286, share: 0.7557, low: 0.7021, high: 0.808 },
  waiting: { count: 95, share: 0.2218, low: 0.18, high: 0.27 },
  closed: { count: 7, share: 0.0225, low: 0.01, high: 0.04 },
};

describe("BlockEbSplit", () => {
  it("shows the estimate as a ring in the status colours, each share with its range, and what it rests on", () => {
    const { container, getByRole } = render(<BlockEbSplit block="IOE09350" split={held} allApproved={0.53} />);
    const text = container.textContent ?? "";
    expect(getByRole("heading", { level: 2 }).textContent).toBe("Employment-based I-485s in IOE09350");
    expect(text).toContain("76% approved");
    expect(text).toContain("likely 70% to 81%");
    expect(text).toContain("From the 388 of the block's 715 I-485J filings that sit right after their own I-485. Every I-485 in IOE09350: 53% approved.");
    expect(text).toContain("never for one case");
    expect(text).toContain("national interest waiver and EB-1A cases");
    const parts = [...container.querySelectorAll("li")].map((li) => li.textContent);
    expect(parts.map((part) => part?.match(/\d+%$/)?.[0])).toEqual(["76%", "22%", "2%"]);
    expect(container.querySelectorAll("svg path[data-tip]")).toHaveLength(3);
    expect(getByRole("link", { name: /USCIS's own figures by field office/ }).getAttribute("href")).toBe("/i485-by-field-office");
  });

  it("where the pairing doesn't hold, says the status page gives no basis and points to USCIS's own split", () => {
    const weak: EbSplit = { i485: 900, filedWithJ: 40, paired: 5, chance: 0.08, holds: false };
    for (const split of [weak, null]) {
      const { container, unmount } = render(<BlockEbSplit block="IOE09001" split={split} allApproved={0.4} />);
      const text = container.textContent ?? "";
      expect(text).toContain("doesn't say whether an I-485 is employment-based or family-based");
      expect(text).not.toContain("approved");
      expect(container.querySelector("svg path[data-tip]")).toBeNull();
      unmount();
    }
  });
});
