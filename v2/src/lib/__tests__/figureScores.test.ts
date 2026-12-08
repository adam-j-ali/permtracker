/**
 * The admin's view of our figures scored against DOL's and USCIS's own (figure_scores, score_official_figures.py): one
 * line per figure and scope, newest day first, in plain words, with whether it's inside its tolerance.
 */
import { describe, expect, it } from "vitest";

import { scoreLines, waitLines } from "../figureScores";

const row = (o: Record<string, string | number | null>) => ({
  figure: "perm.pending", scope: "every open case", as_of: "2026-09-30", unit: "cases", ours: 92931, theirs: 90121,
  tolerance: 901, gap: 2810, gap_pct: 3.12, within: 0, ours_source: "x", theirs_source: "y", theirs_read_on: "2026-11-25",
  note: "n", computed_at: 1, ...o,
});

describe("scoreLines", () => {
  it("names each figure in words, newest day first, with the gap and whether it's inside the tolerance", () => {
    const lines = scoreLines([
      row({}),
      row({ scope: "DOL's apparent scope", ours: 89969, gap: -152, gap_pct: -0.17, within: 1 }),
      row({ figure: "perm.analyst_review_mean_30d", scope: "analyst review decisions", as_of: "2026-10-31", unit: "days",
            ours: 300.8, theirs: 300, tolerance: 3, gap: 0.8, gap_pct: 0.27, within: 1 }),
    ]);
    expect(lines.map((l) => l.title)).toEqual([
      "Days to a decision out of analyst review, last 30 days",
      "PERM cases pending",
      "PERM cases pending",
    ]);
    expect(lines[1]).toMatchObject({ scope: "DOL's apparent scope", within: true, gapText: "-152 cases (-0.17%)" });
    expect(lines[2]).toMatchObject({ within: false, gapText: "+2,810 cases (+3.12%)" });
  });
  it("names a USCIS receipts score by its form and month, and says the official count is USCIS's", () => {
    const [receipts, pending] = scoreLines([
      row({}),
      row({ figure: "uscis.receipts.I-765", scope: "the sample's online IOE09 numbers, by received month",
            as_of: "2026-10-31", unit: "receipts", ours: 61181, theirs: 138705, gap: -77524, gap_pct: -55.89 }),
    ]);
    expect(receipts).toMatchObject({ title: "I-765 receipts in the month", agency: "USCIS",
                                     gapText: "-77,524 receipts (-55.89%)" });
    expect(pending).toMatchObject({ title: "PERM cases pending", agency: "DOL" });
  });
  it("names a USCIS pending score by its form, counted at the month's end", () => {
    const [l] = scoreLines([
      row({ figure: "uscis.pending.I-751", scope: "the sample's online IOE09 numbers received since 2018-07",
            as_of: "2026-12-31", ours: 368468, theirs: 379117, gap: -10649, gap_pct: -2.81 }),
    ]);
    expect(l).toMatchObject({ title: "I-751 pending at the month's end", agency: "USCIS",
                              gapText: "-10,649 cases (-2.81%)" });
  });
  it("names the month estimates by form, a share's gap in points and a time's in months", () => {
    const scope = "the sample's rolling group: cases drawn at random from the online numbers, watched to their decision";
    const [denied, months, old] = scoreLines([
      row({ figure: "uscis.denied_share.I-765", scope, as_of: "2026-12-31", unit: "percent", ours: 5, theirs: 4.5,
            gap: 0.5, gap_pct: 11.11, within: 1 }),
      row({ figure: "uscis.pending_6mo_share.I-765", scope, as_of: "2026-12-31", unit: "percent", ours: 40,
            theirs: 38, gap: 2, gap_pct: 5.26, within: 1 }),
      row({ figure: "uscis.processing_months.I-765", scope, as_of: "2026-12-31", unit: "months", ours: 4,
            theirs: 4.2, gap: -0.2, gap_pct: -4.76, within: 1 }),
    ]);
    expect(denied).toMatchObject({ title: "I-765 denials among the month's decisions", agency: "USCIS",
                                   gapText: "+0.5 points" });
    expect(old).toMatchObject({ title: "I-765 pending over six months at the month's end", gapText: "+2 points" });
    expect(months).toMatchObject({ title: "I-765 months from receipt to decision", gapText: "-0.2 months (-4.76%)" });
  });
  it("lists each figure that can't score yet once, with its forms and why", () => {
    const why = "these are the sample's month estimates, frozen on the 1st after each month";
    const lines = waitLines([
      { figure: "uscis.denied_share.I-765", scope: "denials among the month's approvals and denials", reason: why },
      { figure: "uscis.denied_share.I-485", scope: "denials among the month's approvals and denials", reason: why },
      { figure: "uscis.processing_months.I-485", scope: "receipt to completion", reason: "it needs dated completions" },
      { figure: "uscis.pending.I-485", scope: "at the month's end", reason: "USCIS's newest report is for 2026-10" },
    ]);
    expect(lines).toEqual([
      { key: `uscis.denied_share|${why}`, title: "Denials among the month's decisions", agency: "USCIS",
        forms: ["I-485", "I-765"], reason: why },
      { key: "uscis.processing_months|it needs dated completions", title: "Average months from receipt to completion",
        agency: "USCIS", forms: ["I-485"], reason: "it needs dated completions" },
      { key: "uscis.pending|USCIS's newest report is for 2026-10", title: "Pending at the month's end",
        agency: "USCIS", forms: ["I-485"], reason: "USCIS's newest report is for 2026-10" },
    ]);
  });
  it("reads libSQL's string numbers the same as numbers", () => {
    const [l] = scoreLines([row({ ours: "92931", theirs: "90121", gap: "2810", gap_pct: "3.12", within: "0" })]);
    expect(l).toMatchObject({ ours: 92931, theirs: 90121, within: false });
  });
});
