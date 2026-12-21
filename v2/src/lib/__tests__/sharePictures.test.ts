import { describe, expect, it } from "vitest";

import { holdAnswer, holdShareLine, type EmployerStageRow } from "@/lib/employerStages";
import { formatAsOf } from "@/lib/dolFormat";
import { longDate } from "@convex/lib/months";
import { layoutBlockPicture } from "@/lib/blockPicture";
import { entityHref } from "@/lib/entityPayload";
import { layoutHoldPicture } from "@/lib/holdPicture";
import { pictureWords } from "@/lib/pictureFrame";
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
    const answer = holdAnswer(pick, { employers: [row], alsoHeld: [], logFrom: "2026-08-27" });
    const line = holdShareLine(answer, "2026-12-13", entityHref("employer", pick.slug));
    const words = pictureWords(layoutHoldPicture(pick.name, answer, "2026-12-13"));
    expect(figures(words)).toEqual(figures(line));
    expect(words).toContain(longDate("2026-12-13"));
    expect(words).toContain(longDate("2026-12-10"));
  });
});
