import { describe, expect, it } from "vitest";

import { guideSections } from "../guideSections";

/**
 * The questions a person asks after PERM, and the guide that answers each: the assistant answers from these sections,
 * so a question that stops finding its guide is answered from memory again.
 */
const OWNERS: [question: string, article: RegExp][] = [
  ["Can I travel while my I-485 is pending?", /travel-while-i-485-is-pending/],
  ["I'm on H-1B, can I leave the US before my green card is approved?", /travel-while-i-485-is-pending/],
  ["Does my EAD get an automatic extension?", /ead-renewal-no-automatic-extension/],
  ["What if my priority date retrogresses after I file?", /priority-date-retrogressed-after-filing/],
  ["Can my employer make me pay the PERM attorney fees?", /perm-attorney-fees-employer-must-pay/],
  ["How do I extend my H-1B past six years?", /h1b-six-year-limit-with-perm-pending/],
  ["Do unpaid taxes affect my I-485?", /taxes-and-i485-approval/],
  ["My PERM was denied, what now?", /perm-denied-what-happens-next|perm-appeal/],
];

describe("the assistant's guide sections", () => {
  it.each(OWNERS)("%s", (question, article) => {
    expect(guideSections(question).map((s) => s.page).join(" ")).toMatch(article);
  });

  it("carries the exception for someone returning in H-1B or L-1 status", () => {
    for (const asked of ["Can I travel while my I-485 is pending?", "I'm on H-1B, can I leave the US before my green card is approved?"]) {
      expect(guideSections(asked).map((s) => s.text).join(" "), asked).toMatch(/In H-1B or L-1 status, you can (?:leave the US and )?come back/);
    }
  });

  it("reads a drawn figure as sentences, never as its code", () => {
    const asked = [...OWNERS.map(([q]) => q), "What are the three routes after a denied PERM: reconsideration, BALCA or refile?"];
    const said = asked.flatMap((q) => guideSections(q, 12)).map((s) => s.text).join("\n");
    expect(said).toContain("Reconsideration: The officer who denied it looks again. Within 30 days.");
    expect(said).not.toMatch(/\{ |picture: |tint: |<[A-Z]/);
  });

  it("never reads a picture's description, whose figures are the day's it was taken", () => {
    const asked = [...OWNERS.map(([q]) => q), "How long does the work permit take with a pending I-485?", "PERM processing time", "FTA0 silent update"];
    const said = asked.flatMap((q) => guideSections(q, 12)).map((s) => s.text).join("\n");
    expect(said).not.toMatch(/src="|aspectRatio|caption=/);
    expect(said).toContain("work permit");
  });

  it("gives nothing for a question with no word of ours, and at most two parts of one guide", () => {
    expect(guideSections("???")).toEqual([]);
    const from = guideSections("priority date", 6).map((s) => s.page.split("#")[0]);
    expect(Math.max(...from.map((p) => from.filter((x) => x === p).length))).toBeLessThanOrEqual(2);
  });
});
