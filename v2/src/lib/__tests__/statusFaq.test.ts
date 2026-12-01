/**
 * The status page answers, in words, the question people ask an AI ("What does analyst review mean for a pending PERM
 * application?"): the Nov 30 2026 grounded check cited law firms and a third party's blog, though this page defines it.
 * The answer is the page's own definition with its live share, so the FAQ and the glossary never say different things.
 */
import { describe, expect, it } from "vitest";

import { getStatusMeaning, statusFaq } from "../permStatus";

describe("statusFaq", () => {
  it("answers what analyst review means from the page's own definition, with the live share and its day", () => {
    const [first] = statusFaq({ n: 62000, total: 80084 }, "December 1, 2026");
    expect(first!.q).toBe("What does analyst review mean for a pending PERM application?");
    expect(first!.a.startsWith(getStatusMeaning("ANALYST REVIEW")!.summary)).toBe(true);
    expect(first!.a).toContain("As of December 1, 2026, 62,000 of the 80,084 PERM cases waiting at DOL (77%) were in analyst review.");
  });

  it("leaves the figure out when the count can't be read, never a guessed one", () => {
    const [first] = statusFaq(null, null);
    expect(first!.a).toBe(getStatusMeaning("ANALYST REVIEW")!.summary);
  });

  it("asks about the other two states people ask about, each answered from its own entry", () => {
    const all = statusFaq(null, null);
    expect(all.map((f) => f.q)).toEqual([
      "What does analyst review mean for a pending PERM application?",
      "What does application on hold mean on a PERM case?",
      "What does RFI issued mean on a PERM case?",
    ]);
    const rfi = getStatusMeaning("RFI ISSUED")!;
    expect(all[2]!.a).toContain(rfi.summary);
    if (rfi.deadline) expect(all[2]!.a).toContain(`Its deadline: ${rfi.deadline.charAt(0).toLowerCase()}${rfi.deadline.slice(1)}`);
  });
});
