import { describe, expect, it } from "vitest";

import { QUESTIONS, RESULTS, START, questionById, resultById } from "../formChooser";
import { FORM_PAGES } from "../uscisForms";

/** Every way through, as the labels picked and the result reached. */
function paths(id = START, taken: string[] = []): { taken: string[]; result: string }[] {
  const q = questionById.get(id);
  if (!q) return [{ taken, result: id }];
  return q.options.flatMap((o) => paths(o.to, [...taken, o.label]));
}
const forms = (id: string) => resultById.get(id)!.forms;
const words = (id: string) => JSON.stringify(resultById.get(id));

describe("which USCIS form", () => {
  it("asks at most four questions and ends on a result every way", () => {
    for (const p of paths()) {
      expect(p.taken.length, p.taken.join(" > ")).toBeLessThanOrEqual(4);
      expect(resultById.has(p.result), p.result).toBe(true);
    }
    const reached = new Set(paths().map((p) => p.result));
    expect(RESULTS.filter((r) => !reached.has(r.id))).toEqual([]);
    expect(QUESTIONS.filter((q) => q.id !== START && !QUESTIONS.some((o) => o.options.some((x) => x.to === q.id)))).toEqual([]);
  });

  it("names only forms this site has a page for, Supplement J aside", () => {
    const known = new Set(FORM_PAGES.map((p) => p.form));
    for (const r of RESULTS) for (const f of r.forms) if (f !== "I-485 Supplement J") expect(known.has(f), f).toBe(true);
  });

  it("keeps the rules that would hurt if wrong", () => {
    expect(forms("r-n336")).toEqual(["N-336"]);
    expect(words("r-revoked")).toContain("15 days, or 18");
    expect(words("r-i290b")).toContain("30 days, or 33");
    expect(words("r-i130-lpr")).toContain("only for a spouse and unmarried children");
    expect(words("r-i140-employer")).toContain("PERM");
    // A conditional card that's expiring is never replaced on the I-90; a lost one with time left may be.
    expect(forms("r-i751")).toEqual(["I-751"]);
    expect(forms("r-i90-conditional")).toEqual(["I-90"]);
    // A naturalized person replaces a certificate with the N-565, never the N-600.
    expect(forms("r-n565")).toEqual(["N-565"]);
  });

  it("never prints a last day", () => {
    for (const r of RESULTS) expect(words(r.id)).not.toMatch(/\b(January|February|March|April|May|June|July|August|September|October|November|December) \d|\d{4}-\d{2}-\d{2}/);
  });
});
