import { describe, expect, it } from "vitest";

import {
  EMPLOYER_TITLE_QUALIFIERS,
  employerAnswers,
  employerTitleQualifiers,
  greenCardAnswer,
  h1bAnswer,
  lcaFacts,
  payAnswer,
  uscisFacts,
  waitAnswer,
  type EmployerAnswerFacts,
} from "@/lib/employerAnswers";
import type { ProgramLine } from "@/lib/employerPrograms";

/** A large sponsor with every figure: PERM, LCAs, USCIS approvals, a hold. */
const FULL: EmployerAnswerFacts = {
  name: "Adobe Inc.",
  perm: { decided: 1234, recent12m: 312, ratePct: 98.46 },
  permWage: { median: 152000.4, n: 1180, sinceFy: 2024 },
  lca: { filed: 5678, fromFy: 2008, median: 160500, wageN: 4100, medianFromFy: 2020 },
  uscis: { fy: 2025, approved: 410, partial: false },
  currentFy: 2026,
  wait: {
    medianDays: 480.4,
    decided: 1200,
    recent: { n: 34, p50: 512 },
    field: { p50: 495, windowDays: 90 },
    onHold: { n: 216, since: "Oct 8" },
  },
};

/** A small sponsor: three filings, nothing else on record. */
const SMALL: EmployerAnswerFacts = {
  name: "Acme Bakery LLC",
  perm: { decided: 3, recent12m: 0, ratePct: null },
  permWage: { median: 61000, n: 3, sinceFy: 2024 },
  lca: null,
  uscis: null,
  currentFy: 2026,
  wait: { medianDays: 401, decided: 3, recent: null, field: { p50: 495, windowDays: 90 }, onHold: null },
};

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const sentences = (s: string) => s.split(/(?<=\.)\s+/).filter(Boolean);

describe("greenCardAnswer", () => {
  it("leads with the year's filings, says what a PERM is, then the decided record and its approval rate, then the caveat", () => {
    expect(greenCardAnswer(FULL)).toEqual({
      id: "green-card",
      question: "Does Adobe Inc. sponsor green cards?",
      answer:
        "Adobe Inc. filed 312 PERM applications in the last 12 months. A PERM is the employer's first step toward a worker's green card. " +
        "DOL decided 1,234 of its PERM filings since FY2024, and its approval rate is 98.5%. " +
        "Whether this employer sponsors someone now depends on the job and the employer.",
    });
  });

  it("never says no: a year with no filings is left out, and a withheld rate isn't printed", () => {
    const a = greenCardAnswer(SMALL)!;
    expect(a.answer).toBe(
      "DOL decided 3 PERM filings from Acme Bakery LLC since FY2024, each one the employer's first step toward a worker's green card. " +
        "Whether this employer sponsors someone now depends on the job and the employer.",
    );
    expect(a.answer).not.toMatch(/\bno\b|\bnone\b|doesn't|%/i);
  });

  it("gives the approval rate on its own when no year's filings lead", () => {
    const a = greenCardAnswer({ ...FULL, perm: { decided: 80, recent12m: null, ratePct: 96.25 } })!;
    expect(a.answer).toBe(
      "DOL decided 80 PERM filings from Adobe Inc. since FY2024, each one the employer's first step toward a worker's green card. " +
        "Its approval rate is 96.3%. Whether this employer sponsors someone now depends on the job and the employer.",
    );
  });

  it("is singular for one filing", () => {
    const one = greenCardAnswer({ ...SMALL, perm: { decided: 1, recent12m: 1, ratePct: null } })!;
    expect(one.answer).toContain("filed 1 PERM application in the last 12 months");
    expect(one.answer).toContain("DOL decided 1 of its PERM filings since FY2024");
    const alone = greenCardAnswer({ ...SMALL, perm: { decided: 1, recent12m: 0, ratePct: null } })!;
    expect(alone.answer).toContain("DOL decided 1 PERM filing from Acme Bakery LLC since FY2024, the employer's first step");
  });

  it("answers nothing without a PERM record", () => {
    expect(greenCardAnswer({ ...SMALL, perm: null })).toBeNull();
    expect(greenCardAnswer({ ...SMALL, perm: { decided: 0, recent12m: null, ratePct: null } })).toBeNull();
  });
});

describe("h1bAnswer", () => {
  it("gives the LCAs and USCIS's approvals, then the caveat", () => {
    expect(h1bAnswer(FULL)).toEqual({
      id: "h1b",
      question: "Does Adobe Inc. sponsor H-1B visas?",
      answer:
        "Adobe Inc. filed 5,678 labor condition applications (LCAs) from FY2008 on. An LCA is the filing DOL requires before an H-1B petition. " +
        "On its first decisions in FY2025, USCIS approved 410 H-1B workers for this employer. " +
        "Whether this employer sponsors someone now depends on the job and the employer.",
    });
  });

  it("says so far for a fiscal year USCIS hasn't finished", () => {
    const a = h1bAnswer({ ...FULL, uscis: { fy: 2026, approved: 1, partial: true } })!;
    expect(a.answer).toContain("On its first decisions in FY2026 so far, USCIS approved 1 H-1B worker for this employer.");
  });

  it("leaves out an approval year older than the last three, which isn't news of now", () => {
    const old = h1bAnswer({ ...FULL, uscis: { fy: 2012, approved: 1, partial: false } })!;
    expect(old.answer).not.toMatch(/USCIS|FY2012/);
    expect(h1bAnswer({ ...FULL, uscis: { fy: 2023, approved: 5, partial: false } })!.answer).toContain("FY2023");
    expect(h1bAnswer({ ...FULL, lca: null, uscis: { fy: 2012, approved: 1, partial: false } })).toBeNull();
  });

  it("names the employer in USCIS's sentence when there are no LCAs to name it", () => {
    const a = h1bAnswer({ ...FULL, lca: null })!;
    expect(a.answer).toBe(
      "On its first decisions in FY2025, USCIS approved 410 H-1B workers for Adobe Inc. " +
        "Whether this employer sponsors someone now depends on the job and the employer.",
    );
  });

  it("answers nothing with neither an LCA nor an approval, rather than a no that a missed spelling could make false", () => {
    expect(h1bAnswer(SMALL)).toBeNull();
    expect(h1bAnswer({ ...SMALL, lca: { filed: 0, fromFy: 2020, median: null, wageN: 0, medianFromFy: 2020 } })).toBeNull();
    expect(h1bAnswer({ ...SMALL, uscis: { fy: 2025, approved: 0, partial: false } })).toBeNull();
  });
});

describe("payAnswer", () => {
  it("gives both medians in whole dollars with their counts and years, and says they're sponsored jobs", () => {
    expect(payAnswer(FULL)).toEqual({
      id: "pay",
      question: "What does Adobe Inc. pay sponsored workers?",
      answer:
        "Half the 1,180 PERM filings at Adobe Inc. since FY2024 offered $152,000 a year or more. " +
        "Half its 4,100 H-1B labor condition applications from FY2020 on listed $160,500 a year or more. " +
        "These wages cover sponsored jobs only.",
    });
  });

  it("leaves out a median under 10 wages, and answers nothing when neither has 10", () => {
    expect(payAnswer(SMALL)).toBeNull();
    const lcaOnly = payAnswer({ ...FULL, permWage: { median: 90000, n: 9, sinceFy: 2024 } })!;
    expect(lcaOnly.answer).toBe(
      "Half the 4,100 H-1B labor condition applications from FY2020 on at Adobe Inc. listed $160,500 a year or more. " +
        "These wages cover sponsored jobs only.",
    );
    const permOnly = payAnswer({ ...FULL, lca: null })!;
    expect(permOnly.answer).not.toMatch(/labor condition/);
  });

  it("answers nothing for a median that isn't a wage", () => {
    expect(payAnswer({ ...FULL, permWage: { median: 0, n: 50, sinceFy: 2024 }, lca: null })).toBeNull();
    expect(payAnswer({ ...FULL, permWage: { median: null, n: 50, sinceFy: 2024 }, lca: null })).toBeNull();
  });
});

describe("waitAnswer", () => {
  it("gives its own median, its recent decisions and its holds", () => {
    expect(waitAnswer(FULL)).toEqual({
      id: "wait",
      question: "How long do PERM cases at Adobe Inc. take?",
      answer:
        "Half the PERM cases at Adobe Inc. decided since FY2024 took 480 days or less from filing to decision. " +
        "Of its 34 decisions in the last 90 days, half came within 512 days of filing. " +
        "216 of its cases are on hold at DOL, since Oct 8.",
    });
  });

  it("gives every employer's recent wait when too few of its own were decided", () => {
    expect(waitAnswer(SMALL)!.answer).toBe(
      "Too few PERM cases at Acme Bakery LLC were decided to say how long its own take. " +
        "Across every employer, half the decisions in the last 90 days came within 495 days of filing.",
    );
  });

  it("is singular for one held case, and leaves the hold's day out when it isn't known", () => {
    const a = waitAnswer({ ...FULL, wait: { ...FULL.wait!, onHold: { n: 1, since: null } } })!;
    expect(a.answer).toContain("1 of its cases is on hold at DOL.");
  });

  it("keeps a recent median of its own even when the decided record is thin", () => {
    const a = waitAnswer({ ...SMALL, wait: { ...SMALL.wait!, recent: { n: 6, p50: 430 } } })!;
    expect(a.answer).toBe("Of its 6 decisions in the last 90 days, half came within 430 days of filing.");
  });

  it("answers nothing when no wait is known at all", () => {
    expect(waitAnswer({ ...SMALL, wait: { medianDays: null, decided: 0, recent: null, field: null, onHold: null } })).toBeNull();
    expect(waitAnswer({ ...SMALL, wait: null })).toBeNull();
  });
});

describe("employerAnswers", () => {
  it("asks the two sponsorship questions first, then how long and pay", () => {
    expect(employerAnswers(FULL).map((a) => a.id)).toEqual(["green-card", "h1b", "wait", "pay"]);
    expect(employerAnswers(SMALL).map((a) => a.id)).toEqual(["green-card", "wait"]);
  });

  it("keeps every sentence to 20 words, the name counted as one, and no name ever takes a possessive", () => {
    const long = { ...FULL, name: "Cognizant Technology Solutions US Corporation" };
    for (const facts of [FULL, SMALL, long]) {
      for (const a of employerAnswers(facts)) {
        for (const s of sentences(a.answer.split(facts.name).join("Name"))) expect(words(s), s).toBeLessThanOrEqual(20);
        expect(a.answer).not.toContain(`${facts.name}'s`);
        expect(a.question).not.toContain(`${facts.name}'s`);
        expect(a.answer).not.toMatch(/—/);
      }
    }
  });
});

describe("employerTitleQualifiers", () => {
  it("adds H-1B to the searched phrase only when the page holds H-1B filings, and keeps PERM first", () => {
    expect(employerTitleQualifiers(false)).toEqual(EMPLOYER_TITLE_QUALIFIERS);
    expect(employerTitleQualifiers(true)).toEqual(["PERM, Green Card and H-1B Sponsorship", ...EMPLOYER_TITLE_QUALIFIERS]);
    expect(EMPLOYER_TITLE_QUALIFIERS[0]).toBe("PERM and Green Card Sponsorship");
  });
});

describe("lcaFacts and uscisFacts", () => {
  const line = (over: Partial<ProgramLine> = {}): ProgramLine => ({
    program: "lca",
    published: 900,
    pending: 3,
    medianAnnualWage: 150000,
    wageN: 600,
    medianFromFy: 2020,
    ...over,
  });

  it("counts from FY2008 only once the older files are counted, and reads the median's own first year", () => {
    expect(lcaFacts(line({ olderPublished: 300 }))).toEqual({ filed: 900, fromFy: 2008, median: 150000, wageN: 600, medianFromFy: 2020 });
    expect(lcaFacts(line())!.fromFy).toBe(2020);
    expect(lcaFacts(line({ published: 0 }))).toBeNull();
    expect(lcaFacts(null)).toBeNull();
  });

  const year = (fy: number, n: number) => ({
    fy,
    approved: { new: n, chg: 1, cont: 2, same: 0, amend: 0, conc: 0 },
    denied: { new: 0, chg: 0, cont: 0, same: 0, amend: 0, conc: 0 },
  });

  it("leads with the newest whole fiscal year, every kind summed, as the H-1B panel does", () => {
    const record = { years: [year(2024, 10), year(2025, 20)], names: [], nameCount: 1 };
    expect(uscisFacts(record, "2025-09-30")).toEqual({ fy: 2025, approved: 23, partial: false });
    // Through mid-year: the year before, whole.
    expect(uscisFacts(record, "2025-03-31")).toEqual({ fy: 2024, approved: 13, partial: false });
    expect(uscisFacts({ ...record, years: [year(2025, 20)] }, "2025-03-31")).toEqual({ fy: 2025, approved: 23, partial: true });
    expect(uscisFacts(null, "2025-09-30")).toBeNull();
  });
});
