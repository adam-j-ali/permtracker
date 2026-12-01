/**
 * The I-140 page answers "How long does an I-140 take with premium processing?" from USCIS's own premium processing
 * page (read Dec 1 2026, updated by USCIS Nov 10 2026): a grounded AI answer cited other sites (Nov 30 check). The
 * answer quotes USCIS in under 15 words, names its source with both dates, and sits under its own heading, since the
 * other forms' answers are about one filing waiting for another.
 */
import { describe, expect, it } from "vitest";

import { WAIT_SOURCES, waitAnswers, waitFaqs, waitSection } from "../uscisWaits";

describe("the I-140's premium processing answer", () => {
  const [a] = waitAnswers("I-140");

  it("gives USCIS's 15 and 45 business days, what counts as action, and when the clock restarts", () => {
    expect(a!.question).toBe("How long does an I-140 take with premium processing?");
    expect(a!.answer).toContain("15 business days");
    expect(a!.answer).toContain("45 business days");
    expect(a!.answer).toMatch(/national interest waiver/);
    expect(a!.answer).toMatch(/request for evidence/);
    expect(a!.answer).toContain(`"${a!.quote}"`);
    expect(a!.quote!.split(/\s+/).length).toBeLessThan(15);
  });

  it("rests on USCIS's premium processing page, with USCIS's date and the day it was read", () => {
    const s = WAIT_SOURCES[a!.source];
    expect(s.href).toBe("https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing");
    expect(s.updated).toBe("2026-11-10");
    expect(s.read).toBe("2026-12-01");
  });

  it("goes under its own heading, while the other forms keep theirs, and into the page's FAQ markup", () => {
    expect(waitSection("I-140").title).toBe("How fast premium processing is");
    expect(waitSection("I-765").title).toBe("What waits for what");
    expect(waitFaqs("I-140").map((f) => f.q)).toEqual(["How long does an I-140 take with premium processing?"]);
  });
});
