import { describe, expect, it } from "vitest";

import { validateTimeline, type TimelineInput } from "@/lib/communityTimeline";
import { textWidth, wrapText } from "@/lib/pictureFontMetrics";
import {
  NO_READING,
  asciiOnly,
  exampleCard,
  figureOf,
  formName,
  longestQuiet,
  pictureAlt,
  picturesFromAccount,
  picturesFromTimeline,
  sourceLine,
  type TimelineCard,
} from "@/lib/timelinePicture";
import { MAX_ROWS, PICTURE_WIDTH, layoutPicture } from "@/lib/timelinePictureLayout";
import { readAccount } from "@/lib/uscis/accountReader";

/**
 * The shareable timeline picture: one card per form, from a pasted USCIS account history or a saved green card
 * timeline. Days in process, the office, each update with its code and meaning, the longest stretch with no visible
 * movement, no receipt number or name, and permtracker.app at the foot.
 */

const TODAY = "2026-11-29";

function fields(input: TimelineInput) {
  const r = validateTimeline(input, TODAY);
  if (!r.ok) throw new Error(r.message);
  return r.value;
}

/** Every word a picture draws. */
const words = (card: TimelineCard) =>
  layoutPicture(card)
    .ops.flatMap((o) => (o.op === "text" ? [o.text] : []))
    .join("\n");

describe("a picture from a pasted USCIS account history", () => {
  const PASTE = JSON.stringify({
    receiptNumber: "EAC3512345678",
    applicantName: "Jane Example",
    formType: "I-485",
    submissionDate: "2026-03-02",
    events: [
      { eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z" },
      { eventCode: "FTA0", eventDateTime: "2026-04-10T15:00:00Z" },
      { eventCode: "QZ9", eventDateTime: "2026-09-01T15:00:00Z" },
    ],
  });

  it("counts the days since USCIS received it, names the center, and reads each code", () => {
    const [card] = picturesFromAccount(readAccount(PASTE).cases, TODAY);
    expect(card!.form).toBe("I-485");
    expect(card!.name).toBe("Green card");
    expect(card!.office).toBe("Vermont Service Center");
    expect(card!.start).toEqual({ on: "2026-03-02", how: "received" });
    expect(card!.end).toEqual({ on: TODAY, decided: false });
    expect(card!.days).toBe(272);
    expect(card!.marks.map((m) => [m.on, m.code, m.label])).toEqual([
      ["2026-03-04", "IAF", "Receipt letter emailed"],
      ["2026-04-10", "FTA0", "Database checks received"],
      ["2026-09-01", "QZ9", NO_READING],
    ]);
    // April 10 to September 1 is the longest gap, longer than the 89 days since.
    expect(card!.quiet).toEqual({ from: "2026-04-10", to: "2026-09-01", days: 144, ongoing: false });
    expect(figureOf(card!)).toEqual({ value: "272", unit: "days", line: "since USCIS received the form on March 2, 2026" });
  });

  it("never draws the receipt number or a name, even masked", () => {
    const [card] = picturesFromAccount(readAccount(PASTE).cases, TODAY);
    const drawn = `${words(card!)}\n${pictureAlt(card!)}\n${JSON.stringify(card)}`;
    for (const bit of ["EAC", "3512345678", "5678", "Jane", "Example", "••"]) expect(drawn).not.toContain(bit);
  });

  it("starts at the first update when the paste gives no received day, and the open stretch to today can be the longest", () => {
    const [card] = picturesFromAccount(readAccount("I-765  IAF  01/05/2026\nI-765  FTA0  02/01/2026").cases, TODAY);
    expect(card!.form).toBe("I-765");
    expect(card!.name).toBe("Work permit");
    expect(card!.office).toBeNull();
    expect(card!.start).toEqual({ on: "2026-01-05", how: "first-update" });
    expect(card!.quiet).toEqual({ from: "2026-02-01", to: TODAY, days: 301, ongoing: true });
    expect(figureOf(card!).line).toBe("since the first update on January 5, 2026");
  });

  it("calls a case with no form 'Your case'", () => {
    const [card] = picturesFromAccount(readAccount("FTA0 06/01/2026").cases, TODAY);
    expect(card!.form).toBe("Your case");
    expect(card!.name).toBeNull();
  });
});

describe("a picture from a saved green card timeline", () => {
  it("draws a decided I-485 from filing to approval, with its steps, its field office and the gap between", () => {
    const t = fields({
      route: "adjustment",
      category: "eb2",
      fieldOffice: "HAR",
      i485FiledOn: "2025-10-01",
      biometricsOn: "2025-10-30",
      interviewOn: "2026-05-12",
      greenCardOn: "2026-06-02",
      accountEvents: [{ on: "2025-11-15", form: "i485", code: "FTA0" }],
    });
    const cards = picturesFromTimeline(t, TODAY);
    expect(cards.map((c) => c.form)).toEqual(["I-485"]);
    const [card] = cards;
    expect(card!.office).toBe("Hartford, Connecticut field office");
    expect(card!.end).toEqual({ on: "2026-06-02", decided: true });
    expect(card!.days).toBe(244);
    expect(card!.marks.map((m) => m.label)).toEqual(["Filed", "Biometrics appointment", "Database checks received", "Interview", "Approved"]);
    expect(card!.marks.at(-1)!.kind).toBe("decision");
    // Nov 15 to May 12; the days after the approval never count as waiting.
    expect(card!.quiet).toEqual({ from: "2025-11-15", to: "2026-05-12", days: 178, ongoing: false });
    expect(figureOf(card!).line).toBe("from filing to approval");
    expect(words(card!)).toContain("Approved");
  });

  it("gives the I-140 its center and the family petition its own card, each decided or waiting", () => {
    const emp = picturesFromTimeline(fields({ route: "adjustment", category: "eb2", i140Center: "nebraska", i140FiledOn: "2026-02-01" }), TODAY);
    expect(emp[0]!.form).toBe("I-140");
    expect(emp[0]!.office).toBe("Nebraska Service Center");
    expect(emp[0]!.end.decided).toBe(false);
    expect(emp[0]!.quiet!.ongoing).toBe(true);
    const fam = picturesFromTimeline(fields({ route: "adjustment", category: "f2a", i130FiledOn: "2025-01-10", i130ApprovedOn: "2025-12-01" }), TODAY);
    expect(fam.map((c) => [c.form, c.name, c.days, c.end.decided])).toEqual([["I-130", "Family petition", 325, true]]);
    // Filed, then approved, nothing between: no stretch to name, it would only repeat the days. Still waiting, it's news.
    expect(fam[0]!.quiet).toBeNull();
    expect(emp[0]!.quiet).toMatchObject({ from: "2026-02-01", to: TODAY, days: 301 });
    expect(pictureAlt(fam[0]!)).toContain("325 days from filing to approval. 2 steps.");
  });

  it("counts the work permit from the I-485 filing, as the office lists do, and says so", () => {
    const cards = picturesFromTimeline(fields({ route: "adjustment", category: "eb3", i485FiledOn: "2026-01-02", eadOn: "2026-04-02" }), TODAY);
    const ead = cards.find((c) => c.form === "I-765")!;
    expect(ead.start).toEqual({ on: "2026-01-02", how: "with-i485" });
    expect(ead.days).toBe(90);
    expect(figureOf(ead).line).toBe("from the I-485 filing to approval");
    // With no I-485 day, the card counts its updates instead of guessing a start.
    const alone = picturesFromTimeline(fields({ route: "adjustment", category: "eb3", eadOn: "2026-04-02" }), TODAY);
    expect(figureOf(alone[0]!)).toEqual({ value: "1", unit: "step", line: "approved on April 2, 2026" });
  });

  it("keeps a consular case's interview and visa on their own card, never an I-485", () => {
    const cards = picturesFromTimeline(
      fields({ route: "consular", category: "eb2", i140FiledOn: "2025-01-01", i140ApprovedOn: "2025-06-01", interviewOn: "2026-03-01", greenCardOn: "2026-03-08" }),
      TODAY,
    );
    expect(cards.map((c) => c.form)).toEqual(["I-140", "Immigrant visa"]);
    expect(figureOf(cards[1]!).line).toBe("issued on March 8, 2026");
  });

  it("puts an evidence request on the form it was for", () => {
    const cards = picturesFromTimeline(
      fields({ route: "adjustment", category: "eb2", i140FiledOn: "2026-01-05", rfeForm: "i140", rfeIssuedOn: "2026-02-10", rfeRespondedOn: "2026-03-01" }),
      TODAY,
    );
    expect(cards[0]!.marks.map((m) => m.label)).toEqual(["Filed", "Evidence request issued", "Evidence request answered"]);
  });
});

describe("the longest quiet stretch", () => {
  it("takes the longest gap between distinct days, the earlier on a tie", () => {
    expect(longestQuiet(["2026-01-01", "2026-01-11", "2026-01-21"])).toEqual({ from: "2026-01-01", to: "2026-01-11", days: 10, ongoing: false });
    expect(longestQuiet(["2026-01-01", "2026-01-01"])).toBeNull();
    expect(longestQuiet(["2026-01-01"])).toBeNull();
    expect(longestQuiet(["2026-03-01", "2026-01-01"], "2026-03-01")).toEqual({ from: "2026-01-01", to: "2026-03-01", days: 59, ongoing: true });
  });

  it("counts whole days across the fall clock change", () => {
    expect(longestQuiet(["2026-10-31", "2026-11-02"])!.days).toBe(2);
  });
});

describe("the picture's words and layout", () => {
  const card = exampleCard();

  it("says it's an example on the example, and permtracker.app at the foot", () => {
    const drawn = words(card);
    expect(drawn).toContain("Example case");
    expect(drawn).toContain("permtracker.app");
    expect(sourceLine(card)).toMatch(/^Example case\. A code isn't a decision/);
    expect(pictureAlt(card)).toMatch(/^An example picture of the I-485 timeline\. 281 days since USCIS received the form on January 12, 2026\. At the National Benefits Center\. 5 updates\. The longest stretch with no visible movement is 139 days, from February 20, 2026 to July 9, 2026\. Track your case free at permtracker\.app$/);
  });

  it("draws only ASCII, the letters its fonts carry", () => {
    expect(words(card)).toMatch(/^[\x20-\x7e\n]*$/);
    expect(asciiOnly("fiancé – “quoted”")).toBe('fiance - "quoted"');
    expect(formName("I-129F")).toBe("Fiance petition");
  });

  const inside = (c: TimelineCard) => {
    const { width, height, ops } = layoutPicture(c);
    expect(width).toBe(PICTURE_WIDTH);
    for (const o of ops) {
      if (o.op !== "text") continue;
      const w = textWidth(o.font, o.size, o.text);
      const left = o.align === "right" ? o.x - w : o.x;
      expect(left, o.text).toBeGreaterThanOrEqual(48);
      expect(left + w, o.text).toBeLessThanOrEqual(PICTURE_WIDTH - 48);
      expect(o.y, o.text).toBeLessThanOrEqual(height);
    }
    return height;
  };

  it("keeps every word inside the card and grows with the updates", () => {
    const height = inside(card);
    const longer = { ...card, marks: [...card.marks, ...card.marks.map((m) => ({ ...m, on: "2026-10-01" }))] };
    expect(layoutPicture(longer).height).toBeGreaterThan(height);
  });

  it("keeps the longest wording inside too: a stretch of years still going, a long form name, a decided timeline", () => {
    const [long] = picturesFromAccount([{ receipt: null, formLabel: "I-485J", form: "i485j", center: null, receivedOn: "2020-01-01", updates: [{ on: "2020-01-05", code: "IAF" }] }], TODAY);
    expect(long!.quiet).toMatchObject({ days: 2520, ongoing: true });
    expect(words(long!)).toContain("2,520 days and counting with no visible movement");
    inside(long!);
    const consular = picturesFromTimeline(fields({ route: "consular", category: "eb2", interviewOn: "2026-03-01", greenCardOn: "2026-03-08" }), TODAY);
    inside(consular[0]!);
  });

  it("lists the newest rows when there are too many, and counts the rest", () => {
    const many = { ...card, marks: Array.from({ length: MAX_ROWS + 3 }, (_, i) => ({ on: `2026-0${1 + (i % 9)}-1${i % 10}`, code: "FTA0", label: "Database checks received", kind: "update" as const })) };
    expect(words(many)).toContain("And 3 earlier updates, not shown");
  });

  it("wraps at spaces within the width", () => {
    const lines = wrapText("body", 32, "Response to request notice to application or petition received", 400);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth("body", 32, l)).toBeLessThanOrEqual(400);
  });
});
