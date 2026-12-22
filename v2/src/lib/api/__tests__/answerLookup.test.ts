import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { cleanAnswerQuery, lookupAnswer } from "../answerLookup";

describe("lookupAnswer", () => {
  it("names the page and the step for a question in plain words, with the step's other questions", async () => {
    const r = await lookupAnswer("do we get the premium fee back if it takes more than 15 business days");
    if (!r.ok) throw new Error(r.message);
    expect(r.data.url).toContain("https://permtracker.app/guides/i140-processing-times-and-premium#");
    expect(r.data.step).toBe("The I-140 and premium processing");
    expect(r.data.related.length).toBeGreaterThan(0);
    expect(r.data.related.map((x) => x.question)).not.toContain(r.data.question);
  });

  it("answers a question no page covers with the list of every question", async () => {
    expect(await lookupAnswer("best pizza near me")).toMatchObject({ ok: false, status: 404, url: "https://permtracker.app/faq" });
  });

  it("refuses an empty or endless question", () => {
    expect(cleanAnswerQuery(" ").ok).toBe(false);
    expect(cleanAnswerQuery("x".repeat(301)).ok).toBe(false);
  });
});
