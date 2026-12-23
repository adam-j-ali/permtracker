import { describe, expect, it } from "vitest";

import { buildSystemPromptWithContext } from "@/lib/ai/system-prompt";

describe("the chat's instructions for each side", () => {
  it("speaks plainly to a person waiting on their own case, never in the attorneys' shorthand", () => {
    const p = buildSystemPromptWithContext({ side: "waiting" });
    expect(p).toContain("a person waiting on their own case");
    expect(p).toContain("never by stage codes");
    expect(p).not.toContain("attorneys value efficiency");
    // The shared rules hold on both sides.
    expect(p).toContain('NEVER mention "tool calls"');
  });

  it("sends a question about their own case to their own page first, and never asks for what it holds", () => {
    const p = buildSystemPromptWithContext({ side: "waiting" });
    for (const q of ["when will my case be decided", "is my priority date current", "who's ahead of me", "how many days do I have to answer"]) expect(p).toContain(q);
    expect(p).toContain("never ask them for a date, a category or a country it already gives");
  });

  it("states USCIS's clocks as the calculators do: business days for premium, the letter's day for a request", () => {
    const p = buildSystemPromptWithContext({ side: "managing" });
    expect(p).toContain("BUSINESS days, never calendar days (8 CFR 106.4(e)): 15 for an I-129 and most I-140s, 45 for an I-140 for a multinational manager (EB-1C) or a national interest waiver, 30 for an I-539 or an I-765");
    expect(p).toContain("the date printed on the letter is the deadline");
    expect(p).toContain("at most 84 days, 30 for a notice of intent to deny, plus 3 when mailed");
    expect(p).toContain("may replace ONE of the two Sundays");
  });

  it("keeps the case managers' rules for a case manager", () => {
    const p = buildSystemPromptWithContext({ side: "managing" });
    expect(p).toContain("attorneys value efficiency");
    expect(p).not.toContain("Response Guidelines (a person waiting on their own case)");
  });
});
