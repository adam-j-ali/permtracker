import { describe, expect, it } from "vitest";

import { holdAnswer, holdShareLine, type EmployerStageRow } from "@/lib/employerStages";
import { formatAsOf } from "@/lib/dolFormat";
import { longDate } from "@convex/lib/months";
import { columnsInWords, datedApprovals, formDays, weekApproved } from "@/lib/blockDays";
import { layoutBlockPicture } from "@/lib/blockPicture";
import { entityHref } from "@/lib/entityPayload";
import { layoutHoldPicture } from "@/lib/holdPicture";
import { pictureWords } from "@/lib/pictureFrame";
import { layoutSharePicture } from "@/lib/sharePictureLayouts";
import { monthPace, turnShare, whoseTurn } from "@/lib/uscisMonthPace";
import { blockFormChoices, blockShareLine, blockShareLineMany } from "@/lib/uscisSample";

/**
 * A share picture and the share line beside it say the same thing: every figure and date in the line (its address
 * left out) is on the picture, and the picture carries no figure the line doesn't. So the two can't disagree.
 */
const figures = (s: string) =>
  new Set(
    (s.replace(/permtracker\.app\S*/g, "").match(/\d[\d,.]*%?/g) ?? [])
      .map((t) => t.replace(/[,.]+$/, ""))
      .filter(Boolean),
  );

describe("share pictures carry the share line's figures", () => {
  const choices = blockFormChoices({
    "I-485": [
      { grp: "approved", status: "", n: 1234 },
      { grp: "rfe", status: "", n: 87 },
      { grp: "denied", status: "", n: 3 },
      { grp: "waiting", status: "", n: 2076 },
    ],
    "I-765": [
      { grp: "approved", status: "", n: 2950 },
      { grp: "waiting", status: "", n: 512 },
    ],
  });
  const coverage = { every: true, received: { from: "2026-04-03", to: "2026-04-10" } };

  it("for one form of a receipt block, and for several at once", () => {
    const i485 = choices.find((c) => c.key === "I-485")!;
    const line = blockShareLine("IOE09251", "2026-12-20", i485.mix, coverage, i485);
    const words = pictureWords(layoutBlockPicture("IOE09251", "2026-12-20", [i485], coverage));
    expect(figures(words)).toEqual(figures(line));
    expect(words).toContain(formatAsOf("2026-12-20"));
    expect(words).toContain("April 3 to 10, 2026");

    const both = choices.filter((c) => c.key !== "all");
    const many = blockShareLineMany("IOE09251", "2026-12-20", both, coverage);
    const manyWords = pictureWords(layoutBlockPicture("IOE09251", "2026-12-20", both, coverage));
    expect(figures(manyWords)).toEqual(figures(many));
  });

  it("with a block's approvals on each of the last days", () => {
    const days = { from: "2026-12-13", to: "2026-12-20", byForm: { "I-485": [9, 41, 38, 27, 30, 44, 31, 8], "I-765": [0, 0, 0, 0, 0, 0, 0, 0] } };
    const i485 = choices.find((c) => c.key === "I-485")!;
    const own = formDays(days, "I-485");
    const line = blockShareLine("IOE09251", "2026-12-20", i485.mix, coverage, i485, datedApprovals(own));
    expect(line).toContain("Approved so far: 8 on Sun, Dec 20, 31 on Sat, Dec 19, 44 on Fri, Dec 18. permtracker.app/");
    const words = pictureWords(layoutBlockPicture("IOE09251", "2026-12-20", [i485], coverage, "block", days));
    expect(figures(words)).toEqual(figures(`${line} ${columnsInWords(own)}`));

    const both = choices.filter((c) => c.key !== "all");
    const many = blockShareLineMany("IOE09251", "2026-12-20", both, coverage, (form) => weekApproved(formDays(days, form)));
    expect(many).toContain("219 approved in the last 7 days");
    expect(figures(pictureWords(layoutBlockPicture("IOE09251", "2026-12-20", both, coverage, "block", days)))).toEqual(figures(many));
  });

  it("for an employer with cases on hold", () => {
    const row: EmployerStageRow = {
      name: "THE KROGER CO.",
      slug: "the-kroger-co",
      pending: 26,
      review: 26,
      share: 1,
      byStatus: { "APPLICATION ON HOLD": 20, "RFI ISSUED": 6 },
      holdSince: "2026-12-10",
      holdSinceCases: 20,
      holdUndated: 0,
      holdBeforeLog: 0,
    };
    const pick = { slug: "the-kroger-co", name: "The Kroger Co." };
    const answer = holdAnswer(pick, { employers: [row], alsoHeld: [], logFrom: "2026-08-27", asOf: "2026-12-13" });
    const line = holdShareLine(answer, "2026-12-13", entityHref("employer", pick.slug));
    const words = pictureWords(layoutHoldPicture(pick.name, answer, "2026-12-13"));
    expect(figures(words)).toEqual(figures(line));
    expect(words).toContain(longDate("2026-12-13"));
    expect(words).toContain(longDate("2026-12-10"));
  });
});

describe("a month's approvals, by the month filed, as a line and a picture", () => {
  const doc = {
    month: "2026-12",
    to: "2026-12-21",
    forms: { "I-140": { days: [[400, 20], [300, 10], [300, 5]] as [number, number][], filed: { "2026-12": 80, "2026-11": 320, "2026-10": 140, "2026-09": 200, "2026-05": 5, "2025-02": 235 }, undated: 20 } },
    before: null,
  };
  const pace = monthPace(doc, "I-140")!;
  const turn = whoseTurn(doc, "I-140")!;

  it("draws every filing month down to the last one of any size, and one bar for the rest", () => {
    const { picture } = turnShare(pace, turn, "https://permtracker.app/uscis-decisions/i-140", true);
    expect(picture.rows.map((r) => r.label)).toEqual(["December 2026", "November 2026", "October 2026", "September 2026", "Before September 2026"]);
    // Nothing is lost between the bars: they add up to every case counted.
    expect(picture.rows.reduce((n, r) => n + r.value, 0)).toBe(turn.counted);
    const words = pictureWords(layoutSharePicture(picture));
    expect(words).toContain("1,000");
    expect(words).toContain("permtracker.app");
  });

  it("says when premium cases are in the bars, and only then", () => {
    const address = "https://permtracker.app/uscis-decisions/i-485";
    expect(turnShare(pace, turn, address, true).line).toContain("Premium and regular cases are counted together.");
    expect(turnShare(pace, turn, address, true).picture.note).toContain("Premium and regular");
    expect(turnShare(pace, turn, address, false).line).not.toContain("remium");
  });
});
