import { describe, expect, it } from "vitest";

import { movesSentence, moveWords, postedMoves, type PostedPairRow } from "../postedMoves";

const row = (subtype: string, office: string, before: number, now: number): PostedPairRow => ({ subtype, office, label: `L ${subtype}`, before, now });
const pair = (rows: PostedPairRow[]) => ({ on: "2026-12-15", was: "2026-12-09", rows });

describe("postedMoves", () => {
  it("says which categories went up and down, the biggest move first, and leaves out the ones that didn't", () => {
    const m = postedMoves(pair([row("E11", "SCD", 36, 36), row("E21", "SCD", 3.5, 4), row("EW3", "SCD", 8.5, 7.5)]))!;
    expect(m.moved.map((x) => [x.subtype, moveWords(x)])).toEqual([["EW3", "7.5 months, down from 8.5"], ["E21", "4 months, up from 3.5"]]);
    expect(movesSentence("I-140", m, (d) => d)).toBe("In its 2026-12-15 posting, USCIS raised 1 and lowered 1 of its 3 I-140 categories from the 2026-12-09 posting.");
  });
  it("puts the employment-based row before a bigger move on a rarer ground", () => {
    const m = postedMoves(pair([row("T", "X", 40, 45), { ...row("EB", "X", 10, 10.5), label: "Employment-based adjustment applications" }]))!;
    expect(m.moved.map((x) => x.subtype)).toEqual(["EB", "T"]);
  });
  it("counts offices where several post a category", () => {
    const m = postedMoves(pair([row("A", "X", 5, 6), row("A", "Y", 5, 4), row("A", "Z", 3, 3), row("A", "W", 3, 3)]))!;
    expect(moveWords(m.moved[0]!)).toBe("up at 1, down at 1 of 4 offices");
    expect(movesSentence("N-400", m, (d) => d)).toBe("In its 2026-12-15 posting, USCIS raised its N-400 time at 1 and lowered it at 1 of 4 offices, against the 2026-12-09 posting.");
    const two = postedMoves(pair([row("A", "X", 5, 6), row("A", "Y", 5, 5), row("B", "X", 1, 2)]))!;
    expect(two.moved.map(moveWords)).toContain("X: 6 months, up from 5; Y: 5 months, unchanged");
    expect(m).toMatchObject({ longer: 0, shorter: 0, mixed: 1 });
  });
  it("gives the figures for a form with one time, and says when nothing changed", () => {
    expect(movesSentence("I-751", postedMoves(pair([row("A", "X", 20, 21)]))!, (d) => d)).toBe(
      "In its 2026-12-15 posting, USCIS raised its I-751 time from 20 to 21 months, against the 2026-12-09 posting.");
    expect(movesSentence("I-140", postedMoves(pair([row("A", "X", 5, 5)]))!, (d) => d)).toContain("changed none of its I-140 times");
    expect(postedMoves(null)).toBeNull();
  });
});
