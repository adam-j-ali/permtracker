import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { PremiumNote, premiumWords } from "../PremiumNote";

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

describe("PremiumNote", () => {
  it("gives USCIS's last day and the business days left", () => {
    vi.setSystemTime(new Date(2026, 11, 14, 12));
    render(<PremiumNote caseData={{ i140PremiumProcessing: true, i140ReceiptDate: "2026-12-01" }} />);
    expect(para(/by Tuesday, December 22, 2026, 15 business days from the receipt date\. 6 business days left\./)).toBeInTheDocument();
  });

  it("says the clock is stopped while an I-140 evidence request waits, never for an I-485's", () => {
    vi.setSystemTime(new Date(2026, 11, 14, 12));
    render(
      <PremiumNote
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
    render(<PremiumNote caseData={{ i140PremiumProcessing: true, i140ReceiptDate: "2026-11-23" }} />);
    expect(para(/ended on Tuesday, December 15, 2026 with no decision or evidence request/)).toBeInTheDocument();
    expect(para(/866-315-5718/)).toBeInTheDocument();
  });

  it("draws nothing for an EB-5's I-526, which has no premium processing", () => {
    vi.setSystemTime(new Date(2026, 11, 14, 12));
    const { container } = render(<PremiumNote caseData={{ i140PremiumProcessing: true, i140ReceiptDate: "2026-12-01", ebCategory: "EB-5" }} />);
    expect(container).toBeEmptyDOMElement();
  });
});

/**
 * The other forms (8 CFR 106.4(e)(2), (3), (6), (21)): 15 business days for a petition's I-129, 30 for an OPT work
 * permit's I-765. From Mon Nov 23 2026: Tue Dec 15 2026 and Thu Jan 7 2027 (casePremium.test.ts counts both by hand).
 */
describe("premiumWords on a form other than the I-140", () => {
  const O1 = { caseBasis: "o1", o1Premium: "yes", o1FilingDate: "2026-11-23" };
  const H1B = { caseType: "h1b", h1bFilingDate: "2026-11-02", premiumStartDate: "2026-11-23" };

  it("names the day it counts from, by the form", () => {
    expect(premiumWords(H1B, "2026-12-14", true)).toMatchObject({
      lead: "Premium processing: USCIS approves, denies or asks for evidence by Tuesday, December 15, 2026, 15 business days from the day USCIS received the I-907. 1 business day left.",
      owed: false,
      sample: false,
    });
    expect(premiumWords({ caseBasis: "opt", premiumStartDate: "2026-11-23" }, "2027-01-07", true)?.lead).toBe(
      "Premium processing: USCIS approves, denies or asks for evidence by Thursday, January 7, 2027, 30 business days from the day USCIS's premium clock started. That's today.",
    );
  });

  it("says a refund is owed on an H-1B and an H-2B once the day passes, never on an H-2A", () => {
    expect(premiumWords(H1B, "2026-12-16", true)).toMatchObject({ owed: true, lead: expect.stringContaining("ended on Tuesday, December 15, 2026") });
    expect(premiumWords({ ...H1B, caseType: "h2b" }, "2026-12-16", true)?.owed).toBe(true);
    expect(premiumWords({ ...H1B, caseType: "h2a" }, "2026-12-16", true)).toBeNull();
  });

  it("claims no refund on an O-1 counted from its filing until the case can say premium was asked for later", () => {
    expect(premiumWords(O1, "2026-12-15", false)).toMatchObject({ owed: false, counted: "Counted from the petition's filing date." });
    expect(premiumWords(O1, "2026-12-16", false)).toBeNull();
    expect(premiumWords({ ...O1, o1ApprovalDate: "2026-12-18" }, "2026-12-21", false)).toBeNull();
    expect(premiumWords(O1, "2026-12-16", true)).toMatchObject({ owed: true, counted: expect.stringContaining("add the day USCIS received the I-907") });
    // From the answer to a request, the day it counts from is known.
    expect(premiumWords({ ...O1, o1RfeIssuedDate: "2026-11-24", o1RfeResponseDate: "2026-11-25" }, "2027-01-04", false)?.owed).toBe(true);
  });

  it("names the day that ran out, not a later one USCIS met", () => {
    // Nov 23's period ended Dec 15; USCIS asked on Dec 17, and decided inside the new period from Dec 21.
    const met = { ...H1B, rfeEntries: [{ form: "I-129", receivedDate: "2026-12-17", responseSubmittedDate: "2026-12-21" }], h1bApprovalDate: "2027-01-08" };
    expect(premiumWords(met, "2027-01-11", true)?.lead).toContain("ran out on Tuesday, December 15, 2026");
  });
});
