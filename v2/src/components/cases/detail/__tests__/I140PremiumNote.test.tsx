import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { I140PremiumNote } from "../I140PremiumNote";

/**
 * A premium I-140's clock on the case, both sides: a wrong last day sends a person to USCIS too early or lets a refund
 * go unasked, so the days and the owed line are held here (the rule is premiumClock, convex/lib/perm).
 */
const para = (re: RegExp) => screen.getByText((_, el) => el?.tagName === "P" && re.test(el.textContent ?? ""));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("I140PremiumNote", () => {
  it("gives USCIS's last day and the business days left", () => {
    vi.setSystemTime(new Date(2026, 11, 14, 12));
    render(<I140PremiumNote caseData={{ i140PremiumProcessing: true, i140ReceiptDate: "2026-12-01" }} />);
    expect(para(/by Tuesday, December 22, 2026, 15 business days from the receipt date\. 6 business days left\./)).toBeInTheDocument();
  });

  it("says the clock is stopped while an I-140 evidence request waits, never for an I-485's", () => {
    vi.setSystemTime(new Date(2026, 11, 14, 12));
    render(
      <I140PremiumNote
        caseData={{
          i140PremiumProcessing: true,
          i140ReceiptDate: "2026-11-23",
          rfeEntries: [{ receivedDate: "2026-12-04" }, { receivedDate: "2026-12-07", form: "I-485" }],
        }}
      />,
    );
    expect(para(/stopped for the request for evidence of December 4, 2026/)).toBeInTheDocument();
  });

  it("says the fee is owed back, and how to ask, once the day passes with nothing on the case", () => {
    vi.setSystemTime(new Date(2026, 11, 16, 12));
    render(<I140PremiumNote caseData={{ i140PremiumProcessing: true, i140ReceiptDate: "2026-11-23" }} />);
    expect(para(/ended on Tuesday, December 15, 2026 with no decision or evidence request/)).toBeInTheDocument();
    expect(para(/866-315-5718/)).toBeInTheDocument();
  });

  it("draws nothing for an EB-5's I-526, which has no premium processing", () => {
    vi.setSystemTime(new Date(2026, 11, 14, 12));
    const { container } = render(<I140PremiumNote caseData={{ i140PremiumProcessing: true, i140ReceiptDate: "2026-12-01", ebCategory: "EB-5" }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
