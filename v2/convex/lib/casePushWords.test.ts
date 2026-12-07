/** What a DOL case's browser notification says (convex/lib/casePushWords.ts): the shared move sentence, unnamed. */
import { describe, expect, it } from "vitest";

import { casePush } from "./casePushWords";

const CASE = "A-100-26125-868956";

describe("a case's browser notification", () => {
  it("names the case in its title and says the move in the shared sentence below it", () => {
    expect(casePush(CASE, "ANALYST REVIEW", "CERTIFIED")).toEqual({
      title: `${CASE} moved`,
      body: "DOL's status changed from ANALYST REVIEW to CERTIFIED. Tap to open the case.",
      tag: `case-${CASE}`,
      url: `https://permtracker.app/perm-case-status?case=${CASE}`,
    });
  });

  it("never repeats the title's number in its body: a lock screen shows about three lines", () => {
    for (const number of [CASE, "P-100-26125-123456", "I-200-26125-654321"]) {
      expect(casePush(number, "IN PROCESS", "DETERMINATION ISSUED").body).not.toContain(number);
    }
  });

  it("keeps a long status inside what a notification shows", () => {
    const long = "A STATUS WITH MANY WORDS ".repeat(20).trim();
    expect(casePush(CASE, long, long).body.length).toBeLessThanOrEqual(240);
  });
});
