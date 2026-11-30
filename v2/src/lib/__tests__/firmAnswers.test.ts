import { describe, expect, it } from "vitest";

import { firmAnswers, type FirmAnswerFacts } from "../firmAnswers";

/**
 * The questions people type about a law firm, answered from its page's own figures (Nov 30 2026, Search Console's
 * queries for the firm pages over three months: "<firm> reviews" 105 queries and 1,709 impressions with 3 clicks, then
 * "<firm> perm", its approval rate, and "alternatives to <firm>"). A record, never a review: the answer says so.
 */
const base: FirmAnswerFacts = {
  name: "ACME IMMIGRATION LAW PLLC",
  total: 1234,
  rank: 57,
  firms: 3736,
  certified: 980,
  denied: 20,
  ratePct: 98.0,
  medianDays: 412,
  thinMedian: false,
  topClient: { label: "GLOBEX CORPORATION", n: 210 },
  peers: [{ name: "INITECH LAW LLP" }, { name: "HOOLI LEGAL GROUP" }, { name: "UMBRELLA LAW PC" }],
  peersArea: null,
};

const byId = (facts: FirmAnswerFacts) => Object.fromEntries(firmAnswers(facts).map((a) => [a.id, a]));

describe("firmAnswers", () => {
  it("answers 'reviews' with the record, saying plainly that it isn't one", () => {
    const a = byId(base).reviews!;
    expect(a.question).toBe("Reviews of ACME IMMIGRATION LAW PLLC: what does its PERM record show?");
    expect(a.answer).toContain("PERM Tracker doesn't collect reviews of law firms");
    expect(a.answer).toContain("ACME IMMIGRATION LAW PLLC filed 1,234 PERM cases since FY2024. DOL certified 980 and denied 20 of those it decided (98.0% certified), with a median of 412 days from filing to decision.");
    expect(a.answer).toContain("Its biggest client is GLOBEX CORPORATION");
    expect(a.answer).toMatch(/references/);
  });

  it("says how many cases it files and where that ranks", () => {
    expect(byId(base).cases!.answer).toBe("1,234 PERM cases in DOL's files since FY2024, ranked 57 of 3,736 law firms by cases.");
  });

  it("answers the rate only where the page shows one, and leaves the rate out of the record otherwise", () => {
    const thin = byId({ ...base, ratePct: null });
    expect(thin.rate).toBeUndefined();
    expect(thin.reviews!.answer).not.toMatch(/% certified/);
    expect(byId(base).rate!.answer).toBe("DOL certified 98.0% of the 1,000 cases it decided since FY2024: 980 certified and 20 denied.");
  });

  it("leaves out a median the page calls too thin, and a biggest client with too few cases behind it", () => {
    const a = byId({ ...base, thinMedian: true, topClient: { label: "GLOBEX CORPORATION", n: 2 } }).reviews!;
    expect(a.answer).not.toMatch(/median/);
    expect(a.answer).not.toMatch(/biggest client/);
    expect(a.answer).toContain("(98.0% certified).");
    const bare = byId({ ...base, ratePct: null, thinMedian: true, topClient: null }).reviews!;
    expect(bare.answer).toContain("filed 1,234 PERM cases since FY2024. That record shows");
  });

  it("names firms like it, in its state when they're local, and needs two at least", () => {
    expect(byId(base).alternatives!.answer).toBe(
      "Firms filing a similar number of PERM cases: INITECH LAW LLP, HOOLI LEGAL GROUP and UMBRELLA LAW PC. Each has its own record on PERM Tracker.",
    );
    expect(byId({ ...base, peersArea: "Texas" }).alternatives!.answer).toMatch(/^Firms in Texas filing a similar number/);
    expect(byId({ ...base, peers: [{ name: "INITECH LAW LLP" }] }).alternatives).toBeUndefined();
  });

  it("never gives a firm's name a possessive", () => {
    for (const a of firmAnswers(base)) expect(`${a.question} ${a.answer}`).not.toMatch(/PLLC['’]s/);
  });

  it("says one case, not one cases", () => {
    expect(byId({ ...base, total: 1, certified: 1, denied: 0, ratePct: null }).cases!.answer).toMatch(/^1 PERM case in/);
  });
});
