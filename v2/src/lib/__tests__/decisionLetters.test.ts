import { expect, it } from "vitest";

import { decisionLetters, LETTERS_CAUTION, lettersIntro, lettersLine, type DecisionLettersDoc } from "@/lib/decisionLetters";
import { tooFewWords } from "@/lib/floors";
import type { SampleRfeDoc } from "@/lib/rfeSample";

const DOC: DecisionLettersDoc = {
  from: "2026-12-01",
  to: "2026-12-19",
  forms: { "": [["IOE", 900, 100], ["ZLA", 3, 0]], "I-140": [["IOE", 900, 100], ["LIN", 6, 33], ["ZLA", 3, 0]], "I-130": [["IOE", 500, 20]] },
};
const letter = (share: number, margin: number) => ({ cases: 1_000, asked: share * 10, blocks: 12, share, low: share - margin, high: share + margin });
const RFE: SampleRfeDoc = { as_of: "2026-12-24", forms: [], letters: { "I-140": { IOE: letter(9.1, 1.2), LIN: letter(3.4, 4.1) } } };

it("gives each set its count, a share only from enough decisions, and an evidence share only when it says something", () => {
  const rows = decisionLetters(DOC, RFE, "I-140")!.rows;
  expect(rows.map(lettersLine)).toEqual([
    "900 approved, 100 denied. 90% approved, give or take 2.1 points. 9.1% of the 1,000 open cases we've followed were asked for evidence, give or take 1.2 points.",
    "6 approved, 33 denied. 15% approved, give or take 14.4 points. 3.4% of the 1,000 open cases we've followed were asked for evidence, give or take 4.1 points.",
    `3 approved, 0 denied. ${tooFewWords("share", 3, "decisions")}`,
  ]);
  expect(rows.map((r) => r.name)).toEqual(["USCIS's electronic system", "Nebraska Service Center", "Not on USCIS's list of receipt letters"]);
});

it("gives every form together its counts alone, and nothing for a form with one set of letters or none", () => {
  const all = decisionLetters(DOC, RFE, null)!;
  expect(lettersLine(all.rows[0]!)).toBe("900 approved, 100 denied.");
  expect(lettersIntro(all)).toContain("we saw USCIS decide 1,003 cases.");
  for (const got of [decisionLetters(DOC, RFE, "I-130"), decisionLetters(DOC, RFE, "N-400"), decisionLetters(null, RFE, "I-140")]) expect(got).toBeNull();
});

it("never speaks of an office's efficiency, rank or what's likely", () => {
  expect(`${LETTERS_CAUTION} ${lettersIntro(decisionLetters(DOC, RFE, null)!)}`).not.toMatch(/efficien|rank|chance|likely|should|best|fastest/i);
});
