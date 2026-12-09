/**
 * A form's receipt month as something to share (lib/uscisMonthShare.ts): the text people paste carries the page's
 * own shares (one rule, progressShare over formatShareOf), each part's count only for a month counted in full, the
 * day and the month's link; nothing carries a receipt number; and the card's input holds no text at all.
 */
import { describe, expect, it } from "vitest";

import { formPage } from "../uscisForms";
import { buildFormMonthShare, formMonthCard, formMonthPath, formMonthRow, formMonthTitle, mixNote, monthRowId, sampleMix } from "../uscisMonthShare";
import { monthProgress, progressShare, type MonthProgress, type SampleMonthsDoc } from "../uscisSample";

/** A month's form figure from counts by group; `drawn` false is a month checked number by number. */
const fig = (c: Partial<Record<string, number>>, drawn = false) => {
  const counted = Object.values(c).reduce((a, b) => a + (b ?? 0), 0);
  const gr = (k: number) => ({
    count: k,
    estimated: k,
    share: k / counted,
    low: drawn ? Math.max(0, k / counted - 0.03) : k / counted,
    high: drawn ? Math.min(1, k / counted + 0.03) : k / counted,
  });
  return {
    counted,
    walked_cases: drawn ? 0 : counted,
    drawn_cases: drawn ? counted : 0,
    rest_unknown: false,
    rest_share: drawn ? 1 : null,
    groups: {
      approved: gr(c.approved ?? 0),
      denied: gr(c.denied ?? 0),
      withdrawn: gr(c.withdrawn ?? 0),
      closed: gr(c.closed ?? 0),
      revoked: gr(c.revoked ?? 0),
      rfe: gr(c.rfe ?? 0),
      waiting: gr(c.waiting ?? 0),
    },
  };
};

// April 2026's I-765 counts as the live sample held them on Nov 30 2026: every number checked.
const APRIL = { approved: 39824, denied: 8122, withdrawn: 30, closed: 8, revoked: 1059, rfe: 68, waiting: 36643 };
const DOC: SampleMonthsDoc = {
  as_of: "2026-11-30",
  groups: [],
  by_month: {
    "2026-04": { _whole: 1, _walked_share: 1, "I-765": fig(APRIL) },
    "2026-09": { "I-765": fig({ approved: 430, denied: 10, waiting: 790 }, true) },
    "2026-11": { _whole: 1, _walked_share: 1, "I-765": fig({ approved: 2599, waiting: 55525 }) },
  },
};

const row = (month: string): MonthProgress => monthProgress(DOC, "I-765").find((r) => r.month === month)!;
const RECEIPT = /\b[A-Z]{3}\d{10}\b/;
const BLOCK = /\b(?:IOE|EAC|WAC|LIN|SRC|NBC|MSC|YSC)\d{5,}\b/;

describe("a month counted in full", () => {
  const share = buildFormMonthShare({ form: "I-765", slug: "i-765", row: row("2026-04"), asOf: DOC.as_of });

  it("is the page's own month row, with each part's count", () => {
    const r = row("2026-04");
    expect(r.full).toBe(true);
    expect(r.counts).toEqual({ approved: 39824, closed: 8122 + 1059 + 8, withdrawn: 30, open: 36643 + 68 });
    expect(share.counted).toBe(85754);
    expect(share.parts.map((p) => [p.key, p.share, p.count])).toEqual([
      ["approved", "46%", 39824],
      ["closed", "11%", 9189],
      ["withdrawn", "under 0.1%", 30],
      ["open", "43%", 36711],
    ]);
  });

  it("prints every share by the page's one rule", () => {
    const r = row("2026-04");
    for (const p of share.parts) expect(p.share).toBe(progressShare(r[p.key], r.counted));
  });

  it("gives the text people paste: the title, a line a part with its count, the day, and the month's link", () => {
    expect(share.text).toBe(
      [
        "I-765 cases filed online in April 2026",
        "Approved: 46%, 39,824 cases",
        "Denied or closed: 11%, 9,189 cases",
        "Withdrawn: under 0.1%, 30 cases",
        "Still open: 43%, 36,711 cases",
        "All 85,754 cases checked on USCIS's Case Status page, as of November 30, 2026.",
        `${share.url}`,
      ].join("\n"),
    );
    expect(share.url).toMatch(/\/uscis-processing-times\/i-765\/2026-04$/);
    expect(share.path).toBe("/uscis-processing-times/i-765/2026-04");
    expect(share.address).toBe("permtracker.app/uscis-processing-times/i-765/2026-04");
  });

  it("says everything the picture says in its alt text", () => {
    expect(share.alt).toBe(
      "I-765 cases filed online in April 2026: 46% approved (39,824), 11% denied or closed (9,189), under 0.1% withdrawn (30), 43% still open (36,711). All 85,754 cases checked on USCIS's Case Status page, as of November 30, 2026. permtracker.app",
    );
  });

  it("carries no receipt number and no block code", () => {
    for (const s of [share.text, share.alt, share.basis, share.address]) {
      expect(s).not.toMatch(RECEIPT);
      expect(s).not.toMatch(BLOCK);
    }
  });
});

describe("a sampled month", () => {
  const share = buildFormMonthShare({ form: "I-765", slug: "i-765", row: row("2026-09"), asOf: DOC.as_of });

  it("gives no count a part can't have, and the approved share's range instead", () => {
    expect(row("2026-09").counts).toBeNull();
    expect(share.parts.every((p) => p.count === null)).toBe(true);
    expect(share.range).toMatch(/^likely \d+% to \d+%$/);
    expect(share.text.split("\n")[1]).toBe(`Approved: 35%, ${share.range}`);
    expect(share.basis).toBe("From 1,230 cases checked on USCIS's Case Status page, a random daily draw, as of November 30, 2026.");
  });

  it("leaves out a part with no cases", () => {
    expect(share.parts.map((p) => p.key)).toEqual(["approved", "closed", "open"]);
  });
});

describe("a form whose months mix kinds", () => {
  // USCIS's quarterly row for I-765s filed with a pending I-485, and its posted (c)(9) time at the NBC.
  const quarter = (fy: number, q: number, median: number | null, title = "Application for Employment Authorization (Adjustment Of Status)") => ({
    fy, quarter: q, quarterEnd: "", title, received: 1, approved: 1, denied: 0, completed: 1, pending: 1, medianMonths: median,
  });
  const ROWS = [
    quarter(2026, 2, 5.9),
    quarter(2026, 3, 6.4),
    quarter(2026, 3, 2.1, "Application for Employment Authorization (All Other)"),
  ];
  const posted = (published: string, months: number) => ({
    published,
    postings: [published],
    series: [],
    longestGapDays: 34,
    project: "",
    newest: [
      { form: "I-765", subtype: "147-C9", office: "NBC", posted: months, postedText: null, requestDate: null,
        label: "Based on a pending I-485 adjustment application [(c)(9)]", officeLabel: "National Benefits Center" },
    ],
  });
  const i765 = formPage("i-765")!;

  it("says the month counts every kind, and gives the page's own figures for the work permit beside a pending I-485", () => {
    const mix = sampleMix({ page: i765, rows: ROWS, posted: posted("2026-11-16", 16), today: "2026-12-01" })!;
    expect(mix.note).toBe("Every kind of work permit counts here: asylum, DACA, OPT, H-4, parole and a pending I-485. USCIS's status page doesn't show which.");
    expect(mix.pointer).toBe(
      "For I-765s filed with a pending I-485, USCIS decided half within 6.4 months in FY2026 Q3 (Apr to Jun 2026), and posts 16 months at the National Benefits Center for 8 cases in 10.",
    );
    expect(mix.short).toBe("With a pending I-485: half decided within 6.4 months (FY26 Q3), 8 in 10 within 16 months, by USCIS.");
  });

  it("reads each figure from the data it's given, never a typed one", () => {
    const other = sampleMix({ page: i765, rows: [quarter(2026, 4, 7.2)], posted: posted("2026-11-16", 13.5), today: "2026-12-01" })!;
    expect(other.pointer).toContain("7.2 months in FY2026 Q4");
    expect(other.pointer).toContain("posts 13.5 months");
  });

  it("leaves out a posting too old to stand for now, as the page does, and a median USCIS didn't print", () => {
    expect(sampleMix({ page: i765, rows: ROWS, posted: posted("2025-01-06", 16), today: "2026-12-01" })!.pointer).toBe(
      "For I-765s filed with a pending I-485, USCIS decided half within 6.4 months in FY2026 Q3 (Apr to Jun 2026).",
    );
    expect(sampleMix({ page: i765, rows: [], posted: posted("2026-11-16", 16), today: "2026-12-01" })!.pointer).toBe(
      "For I-765s filed with a pending I-485, USCIS posts 16 months at the National Benefits Center for 8 cases in 10.",
    );
    const none = sampleMix({ page: i765, rows: [], posted: null, today: "2026-12-01" })!;
    expect([none.pointer, none.short]).toEqual([null, null]);
    expect(none.note).toMatch(/^Every kind of work permit counts here/);
  });

  it("says so on every form whose months mix kinds, with no figure where the page has none for one kind, and nothing on a form of one kind", () => {
    const i140 = sampleMix({ page: formPage("i-140")!, rows: [], posted: null, today: "2026-12-01" })!;
    expect(i140).toMatchObject({ note: "Every kind of I-140 counts here: EB-1, EB-2 (the NIW too) and EB-3. USCIS's status page doesn't show which.", pointer: null, short: null });
    expect(sampleMix({ page: formPage("n-400")!, rows: [], posted: null, today: "2026-12-01" })).toBeNull();
    for (const slug of ["i-485", "i-131", "i-130", "i-129", "i-539", "i-360", "i-290b"]) {
      expect(sampleMix({ page: formPage(slug)!, rows: [], posted: null, today: "2026-12-01" }), slug).not.toBeNull();
    }
  });

  it("puts the line in the text people paste, before the link, and in the picture's alt text", () => {
    const mix = sampleMix({ page: i765, rows: ROWS, posted: posted("2026-11-16", 16), today: "2026-12-01" })!;
    const share = buildFormMonthShare({ form: "I-765", slug: "i-765", row: row("2026-04"), asOf: DOC.as_of, mix });
    const lines = share.text.split("\n");
    expect(lines.slice(-4)).toEqual([mix.note, mix.premium, mix.pointer, share.url]);
    expect(share.alt).toContain(mix.note);
    expect(share.alt).toContain(mix.premium!);
    expect(share.alt).toContain(mix.short!);
  });
});

describe("a form people can pay to speed up", () => {
  it("says premium cases count too, so the newest months aren't read as a regular case's pace", () => {
    // USCIS's own list (How Do I Request Premium Processing?, read Dec 8 2026): the I-129 and I-140 whole, the work
    // permit for students' OPT and STEM OPT, the I-539 for F, M and J.
    for (const slug of ["i-140", "i-129"]) {
      const mix = sampleMix({ page: formPage(slug)!, rows: [], posted: null, today: "2026-12-01" })!;
      expect(mix.premium).toMatch(/Premium cases count too/);
      expect(mix.premium).toMatch(/run ahead of a regular case/);
    }
    for (const slug of ["i-765", "i-539"]) {
      const mix = sampleMix({ page: formPage(slug)!, rows: [], posted: null, today: "2026-12-01" })!;
      expect(mix.premium).toMatch(/30 business days/);
    }
  });

  it("says nothing about premium on a form without it", () => {
    expect(mixNote(formPage("i-485")!)).not.toMatch(/[Pp]remium/);
    expect(sampleMix({ page: formPage("i-485")!, rows: [], posted: null, today: "2026-12-01" })!.premium).toBeNull();
  });
});

describe("the link and its card", () => {
  it("names the form page marked at the month, and the row it lands on", () => {
    expect(formMonthPath("n-400", "2026-03")).toBe("/uscis-processing-times/n-400/2026-03");
    expect(monthRowId("2026-03")).toBe("month-2026-03");
    expect(formMonthTitle("I-129F", "2026-09")).toBe("I-129F cases filed online in September 2026");
    expect(() => formMonthTitle("I-765", "2026-13")).toThrow();
  });

  it("gives the card the form, the month and the bar's shares, and no text", () => {
    const share = buildFormMonthShare({ form: "I-765", slug: "i-765", row: row("2026-04"), asOf: DOC.as_of });
    const card = formMonthCard(share);
    expect(Object.keys(card).sort()).toEqual(["form", "fractions", "month"]);
    expect(Object.values(card.fractions).every((f) => typeof f === "number")).toBe(true);
    expect(Object.values(card.fractions).reduce((a, b) => a + (b ?? 0), 0)).toBeCloseTo(1, 9);
  });

  it("finds a month at any age, but never the month still filling or one the sample doesn't hold", () => {
    expect(formMonthRow(DOC, "I-765", "2026-04")?.counted).toBe(85754);
    expect(formMonthRow(DOC, "I-765", "2026-11")).toBeNull();
    expect(formMonthRow(DOC, "I-765", "2025-01")).toBeNull();
    expect(formMonthRow(DOC, "I-485", "2026-04")).toBeNull();
  });

  it("refuses a month with no day to date it", () => {
    expect(() => buildFormMonthShare({ form: "I-765", slug: "i-765", row: row("2026-04"), asOf: "soon" })).toThrow();
  });
});
