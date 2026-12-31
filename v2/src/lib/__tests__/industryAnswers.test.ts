import { describe, expect, it } from "vitest";

import { industryAnswers, type IndustryAnswerFacts } from "../industryAnswers";

/**
 * The questions people type about an industry code, answered from its page's own figures (Nov 30 2026, Search
 * Console's queries for the industry pages over three months: "naics code 541710", "naics code 722110", "722211").
 */
const base: IndustryAnswerFacts = {
  code: "541715",
  naics: {
    code: "541715",
    title: "Research and Development in the Physical, Engineering, and Life Sciences (except Nanotechnology and Biotechnology)",
    edition: 2022,
  },
  editions: [2002, 2022],
  sector: "Professional, Scientific, and Technical Services",
  years: "FY2016 to FY2026",
  total: 1300,
  certified: 1180,
  denied: 20,
  medianWage: 142500,
  employers: [
    { name: "GLOBEX CORPORATION", n: 210 },
    { name: "INITECH LLC", n: 95 },
    { name: "HOOLI INC", n: 40 },
    { name: "UMBRELLA CORP", n: 12 },
  ],
  occupations: [
    { title: "Medical Scientists, Except Epidemiologists", n: 300 },
    { title: "Chemists", n: 120 },
    { title: "Software Developers", n: 1 },
  ],
};

const byId = (facts: IndustryAnswerFacts) => Object.fromEntries(industryAnswers(facts).map((a) => [a.id, a]));

describe("industryAnswers", () => {
  it("says what the code is, by the Census Bureau's title, edition and sector, and how many PERM cases carry it", () => {
    const a = byId(base).what!;
    expect(a.question).toBe("What's NAICS code 541715?");
    expect(a.answer).toBe(
      "In the Census Bureau's 2022 NAICS list, code 541715 is Research and Development in the Physical, Engineering, and Life Sciences (except Nanotechnology and Biotechnology), in the Professional, Scientific, and Technical Services sector. Employers write the code on their PERM green card applications, and DOL decided 1,300 PERM cases that carry it from FY2016 to FY2026.",
    );
  });

  it("names an older code by the edition that listed it, since employers still type it", () => {
    // 722110 left Census's list in 2012 and carried 5,122 PERM decisions by Nov 30 2026.
    const a = byId({ ...base, code: "722110", naics: { code: "722110", title: "Full-Service Restaurants", edition: 2007 }, sector: "Accommodation and Food Services" }).what!;
    expect(a.answer).toBe(
      "In the Census Bureau's 2007 NAICS list, code 722110 is Full-Service Restaurants, in the Accommodation and Food Services sector. Later lists replaced the code, and employers still write it on their PERM green card applications. DOL decided 1,300 PERM cases that carry it from FY2016 to FY2026.",
    );
  });

  it("says plainly when no edition listed the code, and which group's name the page uses", () => {
    const a = byId({ ...base, code: "518299", naics: { code: "518", title: "Computing Infrastructure Providers", edition: 2022 }, sector: "Information" }).what!;
    expect(a.answer).toMatch(/^NAICS code 518299 isn't in any of the Census Bureau's lists from 2002 to 2022\. Its nearest listed group, 518, is Computing Infrastructure Providers, in the Information sector, and this page uses that name\./);
    const none = byId({ ...base, code: "999990", naics: null, sector: null }).what!;
    expect(none.answer).toMatch(/^NAICS code 999990 isn't in any of the Census Bureau's lists from 2002 to 2022, and neither is any group above it\. /);
    expect(none.answer).not.toMatch(/sector/);
  });

  it("gives the certified share over decisions only where the page rates it", () => {
    expect(byId(base).rate!.answer).toBe(
      "Of the 1,200 PERM cases under this code that DOL certified or denied from FY2016 to FY2026, it certified 1,180 (98.3%) and denied 20.",
    );
    expect(byId({ ...base, certified: 15, denied: 4 }).rate).toBeUndefined();
  });

  it("names the top three sponsors with their counts", () => {
    expect(byId(base).sponsors!.answer).toBe(
      "The employers with the most PERM decisions under this code: GLOBEX CORPORATION (210), INITECH LLC (95) and HOOLI INC (40).",
    );
    expect(byId({ ...base, employers: [] }).sponsors).toBeUndefined();
  });

  it("names the jobs and the median certified wage, as a yearly figure", () => {
    expect(byId(base).jobs!.answer).toBe(
      "The jobs with the most PERM decisions under this code: Medical Scientists, Except Epidemiologists (300), Chemists (120) and Software Developers (1). Half of its certified cases listed $142,500 a year or more, as filed.",
    );
    expect(byId({ ...base, medianWage: null }).jobs!.answer).not.toMatch(/wage/);
  });

  it("says one case, not one cases", () => {
    expect(byId({ ...base, total: 1, certified: 1, denied: 0 }).what!.answer).toMatch(/DOL decided 1 PERM case that carries it/);
  });

  it("never gives a name DOL prints a possessive", () => {
    for (const a of industryAnswers(base)) expect(`${a.question} ${a.answer}`).not.toMatch(/(CORPORATION|LLC|INC)['’]s/);
  });
});
