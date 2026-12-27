import { describe, expect, it } from "vitest";

import {
  editDistance,
  everyWordScore,
  FUZZY_MATCH_MIN,
  FuzzyIndex,
  fuzzyScore,
  hasEveryWord,
  normalizeText,
  opensWordRun,
  rankFuzzy,
} from "../fuzzy";

/**
 * The one fuzzy matcher every search on the site falls back on when an exact
 * match finds nothing: names as DOL prints them (capitals, punctuation, form
 * words), page titles, and paths typed by hand.
 */
describe("normalizeText", () => {
  it("lowercases, drops punctuation and accents, and keeps word breaks", () => {
    expect(normalizeText("Amazon.com Services, LLC")).toBe("amazon com services llc");
    expect(normalizeText("  José   Pérez & Sons ")).toBe("jose perez and sons");
    expect(normalizeText("perm-processing_times")).toBe("perm processing times");
  });
});

describe("editDistance", () => {
  it("counts insertions, deletions, substitutions and swapped neighbours", () => {
    expect(editDistance("procesing", "processing", 3)).toBe(1);
    expect(editDistance("teh", "the", 3)).toBe(1);
    expect(editDistance("infosis", "infosys", 3)).toBe(1);
    expect(editDistance("kitten", "sitting", 5)).toBe(3);
  });

  it("stops past the limit instead of finishing the table", () => {
    expect(editDistance("abcdefgh", "zyxwvuts", 2)).toBe(3);
  });
});

describe("fuzzyScore", () => {
  it("scores an exact or contained name at the top", () => {
    expect(fuzzyScore("microsoft corporation", "Microsoft Corporation")).toBe(1);
    expect(fuzzyScore("microsoft", "Microsoft Corporation")).toBeGreaterThanOrEqual(0.9);
  });

  it("forgives a typo in a word", () => {
    expect(fuzzyScore("amazn", "Amazon.com Services LLC")).toBeGreaterThanOrEqual(0.7);
    expect(fuzzyScore("microsfot", "Microsoft Corporation")).toBeGreaterThanOrEqual(0.7);
    expect(fuzzyScore("perm procesing times", "PERM processing times")).toBeGreaterThanOrEqual(0.85);
  });

  it("forgives spacing: one word against two, and the reverse", () => {
    expect(fuzzyScore("walmart", "Wal-Mart Associates")).toBeGreaterThanOrEqual(0.8);
    expect(fuzzyScore("j p morgan", "JPMorgan Chase")).toBeGreaterThanOrEqual(0.8);
  });

  it("does not call unrelated names close", () => {
    expect(fuzzyScore("google", "Amazon.com Services LLC")).toBeLessThan(0.5);
    expect(fuzzyScore("deloitte", "Delta Air Lines")).toBeLessThan(0.6);
  });

  it("allows no edits on a word too short to be a typo of anything in particular", () => {
    expect(fuzzyScore("ibx", "IBM")).toBeLessThan(0.6);
    // Opening a word still matches, typo rules aside.
    expect(fuzzyScore("ib", "IBM Corporation")).toBeGreaterThanOrEqual(FUZZY_MATCH_MIN);
  });

  it("answers 0 for an empty query rather than matching everything", () => {
    expect(fuzzyScore("", "Anything")).toBe(0);
    expect(fuzzyScore("   ", "Anything")).toBe(0);
  });
});

describe("rankFuzzy", () => {
  const names = ["Intel Corporation", "Infosys Limited", "Infor (US) LLC", "Tata Consultancy Services"];

  it("puts the closest name first and leaves out what isn't close", () => {
    const out = rankFuzzy("infosis", names, (n) => n);
    expect(out[0]?.item).toBe("Infosys Limited");
    expect(out.map((r) => r.item)).not.toContain("Tata Consultancy Services");
  });

  it("ranks a whole-word match above the same letters inside a longer word", () => {
    const out = rankFuzzy("intel", ["Intellectt Inc", "Intel Corporation"], (n) => n);
    expect(out[0]?.item).toBe("Intel Corporation");
  });

  it("caps the list and keeps the input order for ties", () => {
    const out = rankFuzzy("inf", ["Infor A", "Infor B", "Infor C"], (n) => n, { limit: 2 });
    expect(out.map((r) => r.item)).toEqual(["Infor A", "Infor B"]);
  });

  it("matches on any of several texts an item carries", () => {
    const pages = [
      { label: "Processing times", href: "/perm-processing-times" },
      { label: "Visa bulletin", href: "/visa-bulletin" },
    ];
    const out = rankFuzzy("perm procesing times", pages, (p) => [p.label, p.href]);
    expect(out[0]?.item.href).toBe("/perm-processing-times");
  });
});

describe("FuzzyIndex", () => {
  const employers = [
    { name: "AmazngCleaning, LLC", n: 2 },
    { name: "Amazon.com Services LLC", n: 2271 },
    { name: "Microsfot Corporation", n: 1 },
    { name: "Microsoft Corporation", n: 6875 },
    { name: "JPMorgan Chase & Co.", n: 924 },
    { name: "Morgan and Morgan, P.A.", n: 1 },
    { name: "NVIDIA Corporation", n: 1772 },
    { name: "Nadia Food Inc", n: 3 },
  ];
  const index = new FuzzyIndex(employers, (e) => e.name, (e) => e.n);

  it("puts the employer people most likely meant first when two names are about as close", () => {
    expect(index.search("amazn")[0]?.item.name).toBe("Amazon.com Services LLC");
    expect(index.search("microsfot")[0]?.item.name).toBe("Microsoft Corporation");
    expect(index.search("nvdia")[0]?.item.name).toBe("NVIDIA Corporation");
  });

  it("takes a whole word (its plural too) over a busier name where the letters only open a word", () => {
    const jobs = new FuzzyIndex(
      [
        { name: "Farmworkers and Laborers, Crop, Nursery, and Greenhouse", n: 847 },
        { name: "Registered Nurses", n: 9 },
      ],
      (j) => j.name,
      (j) => j.n,
    );
    expect(jobs.search("nurse")[0]?.item.name).toBe("Registered Nurses");
  });

  it("finds a name typed with spaces it doesn't have", () => {
    expect(index.search("j p morgan")[0]?.item.name).toBe("JPMorgan Chase & Co.");
  });

  it("finds nothing for nothing like any name", () => {
    expect(index.search("zzqxw")).toEqual([]);
  });

  it("gives every name the score it gets alone, however many names share its words", () => {
    const names = ["Acme Solutions Inc", "Acme IT Solutions LLC", "Solution Acme Inc", "Best Solutions Inc", "IT Solutoins Inc", "ITSolutions Group Inc", "Acne Solutions"];
    for (const typed of ["it solutions inc", "acme solutions", "solutions", "it", "acmesolutions"]) {
      const got = new FuzzyIndex(names, (n) => n).search(typed, { limit: names.length, min: 0.7 });
      expect(got.length).toBeGreaterThan(0);
      for (const { item, score } of got) expect(score, `${typed} / ${item}`).toBe(fuzzyScore(typed, item));
    }
  });

  it("answers the same when built a slice at a time", async () => {
    const sliced = await FuzzyIndex.build(employers, (e) => e.name, (e) => e.n, { chunk: 3 });
    for (const q of ["amazn", "microsfot", "j p morgan", "nvdia"]) {
      expect(sliced.search(q).map((r) => r.item.name)).toEqual(index.search(q).map((r) => r.item.name));
    }
  });
});

describe("everyWordScore", () => {
  const acme = ["Acme Corp", "Senior DevOps Engineer"];
  it("finds a record when every word is found in some field", () => {
    expect(everyWordScore("acme devops", acme)).toBeGreaterThanOrEqual(FUZZY_MATCH_MIN);
  });
  it("forgives a typo in a word", () => {
    expect(everyWordScore("acme devpos", acme)).toBeGreaterThanOrEqual(FUZZY_MATCH_MIN);
    expect(everyWordScore("gogle", ["Google LLC"])).toBeGreaterThanOrEqual(FUZZY_MATCH_MIN);
  });
  it("fails when any word matches nothing", () => {
    expect(everyWordScore("brightline inc", ["Brightline Labs", "Data Analyst"])).toBeLessThan(FUZZY_MATCH_MIN);
    expect(everyWordScore("acme marketing", acme)).toBe(0);
  });
  it("is 0 for an empty query or no fields", () => {
    expect(everyWordScore("", acme)).toBe(0);
    expect(everyWordScore("acme", [undefined, null, ""])).toBe(0);
  });
});

describe("hasEveryWord: the plain search every list filters by (D14)", () => {
  it("keeps everything for an empty search, or one of punctuation only", () => {
    expect(hasEveryWord("", ["Acme Corp"])).toBe(true);
    expect(hasEveryWord("  - ", ["Acme Corp"])).toBe(true);
  });

  it("finds the typed text as one run anywhere, or every typed word opening a word in any order and any field", () => {
    expect(hasEveryWord("devops acme", ["ACME CORP", "Senior DevOps Engineer"])).toBe(true);
    expect(hasEveryWord("sao paulo", ["São Paulo"])).toBe(true);
    expect(hasEveryWord("o'neil", ["O'NEIL & SONS, LLC"])).toBe(true);
    expect(hasEveryWord("sons and", ["O'NEIL & SONS, LLC"])).toBe(true);
    expect(hasEveryWord("vel", ["Software Developers"])).toBe(true);
    expect(hasEveryWord("acme devops", ["ACME CORP", "Accountant"])).toBe(false);
  });

  it("counts a word inside a longer word only as part of the typed run", () => {
    expect(hasEveryWord("employer 0001", ["Employer 00010"])).toBe(true);
    expect(hasEveryWord("employer 0001", ["Employer 00001"])).toBe(false);
    expect(hasEveryWord("ops acme", ["ACME CORP", "Senior DevOps Engineer"])).toBe(false);
  });

  it("finds a name written with gaps from the letters typed together, and only from a word's start", () => {
    expect(hasEveryWord("h1b", ["H-1B"])).toBe(true);
    expect(hasEveryWord("i140", ["Form I-140 petitions"])).toBe(true);
    expect(hasEveryWord("ear", ["the arm"])).toBe(false);
  });

  it("never hides a row a plain case-insensitive substring found", () => {
    const rows = ["Wal-Mart Associates, Inc.", "Amazon.com Services LLC", "Ernst & Young U.S. LLP", "C++ Developer"];
    for (const q of ["wal-mart", "mart ass", ".com serv", "& young", "u.s.", "c++", "LLP"]) {
      for (const r of rows) {
        if (r.toLowerCase().includes(q.toLowerCase())) expect(hasEveryWord(q, [r]), `${q} in ${r}`).toBe(true);
      }
    }
  });
});

describe("opensWordRun", () => {
  it("says where typed letters open a run of words, whether at the first word, and whether they end on a word's end", () => {
    expect(opensWordRun("h1b", ["h", "1b", "visa"])).toEqual({ first: true, whole: true });
    expect(opensWordRun("i14", ["form", "i", "140"])).toEqual({ first: false, whole: false });
    expect(opensWordRun("ear", ["the", "arm"])).toBeNull();
    expect(opensWordRun("a", ["a"])).toBeNull();
  });
});

describe("a swapped letter against a shorter name", () => {
  it("ranks the name one swap away above a shorter name the query merely runs past", () => {
    // "goolge" is "google" with two letters swapped; "Gool" is "goolge" with its last two letters missing.
    expect(fuzzyScore("goolge", "Google LLC")).toBeGreaterThan(fuzzyScore("goolge", "Gool, Inc."));
    expect(rankFuzzy("goolge", ["Gool, Inc.", "Google LLC"], (s) => s)[0]?.item).toBe("Google LLC");
  });

  it("still reads one extra letter as the same name", () => {
    expect(fuzzyScore("microsofts", "Microsoft Corporation")).toBeGreaterThanOrEqual(0.85);
  });
});

describe("FuzzyIndex and a typo in the middle of a short word", () => {
  const names = ["Gool, Inc.", "Google LLC", "Goolee's Grille LLC", "Seoul Gool Dae Gee Inc", "Oracle America, Inc."];
  const filings: Record<string, number> = { "Google LLC": 1617 };
  const index = new FuzzyIndex(names, (s) => s, (s) => filings[s] ?? 1);

  it("finds the name two swapped letters away, though they break most of its letter triplets", () => {
    expect(index.search("goolge").map((r) => r.item)[0]).toBe("Google LLC");
  });

  it("finds it with a changed letter in the middle too", () => {
    expect(index.search("goxgle").map((r) => r.item)).toContain("Google LLC");
  });
});
