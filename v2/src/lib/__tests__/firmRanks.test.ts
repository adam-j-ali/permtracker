import { describe, expect, it } from "vitest";

import {
  NATION,
  certifiedShare,
  filingSplit,
  firmRanksAnswer,
  firmRanksWhere,
  firmRanksAsOf,
  firstRankedYear,
  lastYearWords,
  ordinal,
  rankedPlaces,
  rankedStates,
  shownYear,
  type FirmRanksSummary,
} from "@/lib/firmRanks";

const t = (filings: number) => ({ filings, firms: 3, top10: filings, unnamed: 1 });

const summary: FirmRanksSummary = {
  programs: {
    perm: {
      years: {
        "2024": { through: "2024-09-30", places: { US: t(10), CA: t(4) } },
        "2025": { through: "2025-09-30", places: { US: t(12), TX: t(5), CA: t(3) } },
        // DOL's newest file runs to June: the year isn't finished.
        "2026": { through: "2026-06-30", places: { US: t(9), NY: t(2) } },
      },
    },
    lca: {
      years: {
        "2025": { through: "2025-09-29", places: { US: t(30), WA: t(8) } },
      },
    },
  },
};

describe("firstRankedYear", () => {
  it("is the first fiscal year that ranks any firm in the country, never a year whose files name none", () => {
    const withOld: FirmRanksSummary = {
      programs: {
        // DOL's PERM files name no law firm before FY2015, so those years rank nobody.
        perm: {
          years: {
            "2008": { through: "2008-09-30", places: { US: { filings: 0, firms: 0, top10: 0, unnamed: 900 } } },
            "2015": { through: "2015-09-30", places: { US: t(20) } },
            ...summary.programs.perm.years,
          },
        },
        lca: summary.programs.lca,
      },
    };
    expect(firstRankedYear(withOld, "perm")).toBe(2015);
    expect(firstRankedYear(withOld, "lca")).toBe(2025);
    expect(firstRankedYear({ programs: { perm: { years: {} }, lca: { years: {} } } }, "perm")).toBeNull();
  });
});

describe("shownYear", () => {
  it("shows the newest fiscal year whose decisions run to its last week, not one still loading", () => {
    expect(shownYear(summary, "perm")).toBe(2025);
    expect(shownYear(summary, "lca")).toBe(2025);
  });

  it("falls back to the newest year when none is finished", () => {
    const s: FirmRanksSummary = {
      programs: { perm: { years: { "2026": { through: "2026-06-30", places: {} } } }, lca: { years: {} } },
    };
    expect(shownYear(s, "perm")).toBe(2026);
    expect(shownYear(s, "lca")).toBeNull();
  });
});

describe("firstRankedYear", () => {
  it("is the first fiscal year a program ranks any firm in, which the page's years label reads", () => {
    expect(firstRankedYear(summary, "perm")).toBe(2024);
    expect(firstRankedYear(summary, "lca")).toBe(2025);
  });

  it("skips a year whose file names no firm, so the label never claims it", () => {
    const s: FirmRanksSummary = {
      programs: {
        perm: { years: { "2014": { through: "2014-09-30", places: {} }, "2015": { through: "2015-09-30", places: { US: t(4) } } } },
        lca: { years: { "2019": { through: "2019-09-30", places: { US: t(2) } }, "2020": { through: "2020-09-30", places: { US: t(5) } } } },
      },
    };
    expect(firstRankedYear(s, "perm")).toBe(2015);
    expect(firstRankedYear(s, "lca")).toBe(2019);
  });

  it("is null for a program with nothing ranked", () => {
    const s: FirmRanksSummary = { programs: { perm: { years: {} }, lca: { years: { "2008": { through: null, places: {} } } } } };
    expect(firstRankedYear(s, "perm")).toBeNull();
    expect(firstRankedYear(s, "lca")).toBeNull();
  });
});

describe("places", () => {
  it("lists the country first, then states by code", () => {
    expect(rankedPlaces(summary, "perm", 2025)).toEqual([NATION, "CA", "TX"]);
  });

  it("gives a page to every state either program's shown year ranks, and only those", () => {
    // NY is ranked only in the unfinished FY2026, so it has no page yet.
    expect(rankedStates(summary)).toEqual(["CA", "TX", "WA"]);
  });
});

describe("the page's date", () => {
  it("is the newest decision day either shown year holds", () => {
    expect(firmRanksAsOf(summary)).toBe("2025-09-30");
    expect(firmRanksAsOf(null)).toBeNull();
  });
});

describe("a row in words", () => {
  it("orders like English", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th",
    ]);
  });

  it("says where a firm stood the year before, or that it had no filings", () => {
    expect(lastYearWords(3)).toBe("3rd the year before");
    expect(lastYearWords(null)).toBe("no filings the year before");
  });

  it("leaves withdrawals out of the certified share, and has none with nothing decided", () => {
    expect(certifiedShare({ certified: 9, denied: 1 })).toBe(0.9);
    expect(certifiedShare({ certified: 0, denied: 0 })).toBeNull();
  });
});

describe("filingSplit", () => {
  it("splits every filing into the ten busiest, every other firm and no firm, adding up", () => {
    const s = filingSplit({ filings: 100, firms: 40, top10: 60, unnamed: 25 });
    expect(s).toEqual({ top10: 60, others: 40, unnamed: 25, all: 125 });
    expect(s.top10 + s.others + s.unnamed).toBe(s.all);
  });

  it("gives a place with under ten firms nothing for every other firm", () => {
    expect(filingSplit({ filings: 7, firms: 2, top10: 7, unnamed: 0 })).toEqual({ top10: 7, others: 0, unnamed: 0, all: 7 });
  });
});

describe("firmRanksAnswer", () => {
  const firm = (name: string, filings: number) => ({ name, filings });

  it("names the busiest firm for each program, once when one firm leads both", () => {
    expect(
      firmRanksAnswer({ fy: 2025, top: firm("Fragomen", 1234) }, { fy: 2025, top: firm("Fragomen", 5678) }),
    ).toBe("In FY2025, Fragomen filed the most PERM cases (1,234) and the most certified H-1B LCAs (5,678).");
  });

  it("names a different firm for H-1B when another leads it", () => {
    expect(
      firmRanksAnswer({ fy: 2025, top: firm("Fragomen", 9000) }, { fy: 2025, top: firm("Berry Appleman", 12000) }),
    ).toBe("Most PERM cases in FY2025: Fragomen (9,000). Most certified H-1B LCAs: Berry Appleman (12,000).");
  });

  it("names each program's own year when they differ, and drops a program with no ranking", () => {
    expect(firmRanksAnswer({ fy: 2025, top: firm("A", 10) }, { fy: 2026, top: firm("B", 20) })).toBe(
      "Most PERM cases in FY2025: A (10). Most certified H-1B LCAs in FY2026: B (20).",
    );
    expect(firmRanksAnswer({ fy: 2025, top: firm("A", 1) }, { fy: null, top: null })).toBe("Most PERM cases in FY2025: A (1).");
    expect(firmRanksAnswer({ fy: null, top: null }, { fy: 2026, top: firm("B", 2) })).toBe(
      "Most certified H-1B LCAs in FY2026: B (2).",
    );
    expect(firmRanksAnswer({ fy: null, top: null }, { fy: null, top: null })).toBeNull();
  });

  it("holds the page shape's 25 words with two long firm names, the longest pair DOL printed on Dec 1 2026", () => {
    const words = (s: string | null) => (s ?? "").split(/\s+/).filter((w) => /[A-Za-z]/.test(w)).length;
    const answer = firmRanksAnswer(
      { fy: 2026, top: firm("LAW OFFICES OF YUN JUNG YANG LLC", 150) },
      { fy: 2026, top: firm("Ogletree, Deakins, Nash, Smoak & Stewart, P.C.", 502) },
    );
    expect(words(answer)).toBeLessThanOrEqual(25);
  });
});

describe("firmRanksWhere", () => {
  it("says the place of the jobs, or the whole country", () => {
    expect(firmRanksWhere("TX")).toBe("for jobs in Texas");
    expect(firmRanksWhere(NATION)).toBe("across the country");
  });
});
