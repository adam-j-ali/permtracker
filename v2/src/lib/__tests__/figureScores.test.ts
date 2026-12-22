/**
 * The admin's view of our figures scored against DOL's and USCIS's own (figure_scores, score_official_figures.py): one
 * line per figure and scope, newest day first, in plain words, with whether it's inside its tolerance.
 */
import { describe, expect, it } from "vitest";

import { scoreGroups, scoreLines, scoreSummary, waitLines } from "../figureScores";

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

describe("each line reads as what it is (Dec 9 2026)", () => {
  const receipts = (form: string, ours: number, theirs: number) =>
    row({ figure: `uscis.receipts.${form}`, scope: "the sample's online IOE09 numbers, by received month",
          as_of: "2026-10-31", unit: "receipts", ours, theirs, gap: ours - theirs, gap_pct: null, within: 0, kind: "coverage" });

  it("names every figure in words, the wage requests included, and its scope by the month", () => {
    const [line] = scoreLines([row({ figure: "pwd.pending_perm", scope: "received 2026-08", as_of: "2026-11-30",
                                     unit: "requests", kind: "score" })]);
    expect(line).toMatchObject({ title: "PERM wage requests waiting", scopeLabel: "Received August 2026" });
    expect(scoreLines([receipts("I-130", 26438, 47268)])[0]!.scopeLabel).toBe("October 2026");
  });

  const month = (form: string, as_of: string, ours: number, theirs: number) => ({ ...receipts(form, ours, theirs), as_of });

  it("reads a part of USCIS's count as the share it covers, never as outside", () => {
    const [a] = scoreLines([receipts("I-130", 26438, 47268)]);
    expect(a!.status).toBe("coverage");
    expect(a!.covers).toBeCloseTo(0.559, 3);
    expect(a!.nearlyAll).toBe(false);
  });

  it("reads a form the sample counts nearly whole as nearly all, a month above included: a month's edge moves cases", () => {
    // 12,230 + 12,035 of 11,657 + 13,073: 98.1% together, one month 4.9% above.
    const lines = scoreLines([month("I-751", "2026-10-31", 12230, 11657), month("I-751", "2026-09-30", 12035, 13073)]);
    expect(lines.map((l) => [l.status, l.nearlyAll])).toEqual([["coverage", true], ["coverage", true]]);
  });

  it("judges a form by its newest 12 months together: months before the sample held it don't make October a check", () => {
    // Dec 14 2026: Nov 2022 to Feb 2023 at almost none of USCIS's took the I-751 from 100% to 91% over every month.
    const old = [["2022-11-30", 25, 10045], ["2022-12-31", 0, 10281], ["2023-01-31", 0, 12038], ["2023-02-28", 169, 11351]] as const;
    const recent = Array.from({ length: 11 }, (_, i) => month("I-751", `2025-${String(i + 1).padStart(2, "0")}-28`, 12500, 12500));
    const lines = scoreLines([
      ...old.map(([d, o, w]) => month("I-751", d, o, w)),
      ...recent,
      month("I-751", "2026-10-31", 12230, 11657),
    ]);
    const october = lines.find((l) => l.asOf === "2026-10-31")!;
    expect([october.status, october.nearlyAll]).toEqual(["coverage", true]);
  });

  it("calls a month above the whole a check when the form's months together cover clearly less, or clearly more", () => {
    const part = scoreLines([month("I-130", "2026-10-31", 30000, 29000), month("I-130", "2026-09-30", 20000, 47000)]);
    expect(part.find((l) => l.asOf === "2026-10-31")!.status).toBe("check");
    const over = scoreLines([month("I-751", "2026-10-31", 14000, 11000), month("I-751", "2026-09-30", 13500, 11000)]);
    expect(over.every((l) => l.status === "check")).toBe(true);
  });

  it("says a note once for a card whose lines share it, and on each line when they differ", () => {
    const same = scoreGroups(scoreLines([row({ scope: "received 2026-08", note: "n" }), row({ scope: "received 2026-09", note: "n" })]));
    expect(same[0]!.note).toBe("N");
    const differ = scoreGroups(scoreLines([row({ note: "a" }), row({ scope: "DOL's apparent scope", note: "b" })]));
    expect(differ[0]!.note).toBe("");
    expect(differ[0]!.lines.map((l) => l.noteRest).sort()).toEqual(["A", "B"]);
    const head = scoreGroups(scoreLines([row({ note: "online only" }), row({ scope: "DOL's apparent scope", note: "online only; summed" })]));
    expect(head[0]!.note).toBe("Online only");
    expect(head[0]!.lines.map((l) => l.noteRest).sort()).toEqual(["", "Summed"]);
  });

  it("says a note of several clauses once when every line shares all of it", () => {
    const g = scoreGroups(scoreLines([row({ scope: "received 2026-08", note: "by month; DOL's table counts fewer" }),
                                      row({ scope: "received 2026-09", note: "by month; DOL's table counts fewer" })]));
    expect(g[0]!.note).toBe("By month; DOL's table counts fewer");
    expect(g[0]!.lines.every((l) => l.noteRest === "")).toBe(true);
  });

  it("says one request, not one requests", () => {
    const [line] = scoreLines([row({ figure: "pwd.pending_perm", scope: "received 2026-06", unit: "requests", ours: 8, theirs: 7, gap: 1, gap_pct: 14.29 })]);
    expect(line!.gapText).toBe("+1 request (+14.29%)");
  });

  it("reads a wider count beside a score as context, and a row from before the kind column as a score", () => {
    const lines = scoreLines([row({ kind: "context" }), row({ scope: "DOL's apparent scope", within: 1, kind: null })]);
    const ctx = lines.find((l) => l.scope === "every open case");
    const old = lines.find((l) => l.scope === "DOL's apparent scope");
    expect(old!.status).toBe("inside");
    expect(ctx!.status).toBe("context");
  });

  it("gathers one card per figure, the ones with something outside first, and counts the summary", () => {
    const lines = scoreLines([
      receipts("I-130", 26438, 47268),
      row({ figure: "pwd.pending_perm", scope: "received 2026-08", as_of: "2026-11-30", unit: "requests", within: 0, kind: "score" }),
      row({ figure: "pwd.pending_perm", scope: "received 2026-09", as_of: "2026-11-30", unit: "requests", within: 1, kind: "score" }),
      row({ scope: "DOL's apparent scope", within: 1, kind: "score" }),
    ]);
    const groups = scoreGroups(lines);
    expect(groups.map((g) => g.title)).toEqual(["PERM wage requests waiting", "PERM cases pending",
                                                "USCIS receipts in the month, by form"]);
    expect(groups[2]!.lines[0]!.rowLabel).toBe("I-130, October 2026");
    expect(groups[0]!.lines).toHaveLength(2);
    expect(scoreSummary(lines)).toEqual({ inside: 2, outside: 1, check: 0, other: 1 });
  });
});

describe("a month's approvals against USCIS's own", () => {
  it("reads as the share of USCIS's count ours covers, in a card of its own", () => {
    const [l] = scoreLines([
      row({ figure: "uscis.approved.I-485", scope: "the sample's online cases, by the day on USCIS's notice", as_of: "2026-12-31", unit: "cases", ours: 24000, theirs: 36000, gap: -12000, gap_pct: -33.33, within: 0, tolerance: 0, kind: "coverage" }),
    ]);
    expect(l).toMatchObject({ title: "I-485 approvals in the month", family: "USCIS approvals in the month, by form", status: "coverage", scopeLabel: "December 2026" });
  });
});
