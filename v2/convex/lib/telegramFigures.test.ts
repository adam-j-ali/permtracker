import { describe, expect, it } from "vitest";

import { partHtml } from "./telegramDailyParts";
import { answerEntities, underlineFigures } from "./telegramFigures";

describe("the figures in a bot's answer", () => {
  it.each([
    ["DOL issued 228 wage determinations today.", "DOL issued <u>228</u> wage determinations today."],
    [
      "Most were for requests filed in September 2026 (204) and August 2026 (18), and 6 from other months.",
      "Most were for requests filed in <u>September 2026</u> (<u>204</u>) and <u>August 2026</u> (<u>18</u>), and <u>6</u> from other months.",
    ],
    ["They waited a median of 97 days from the request.", "They waited a median of <u>97 days</u> from the request."],
    ["1,273 applications decided today: 1,258 certified, 2 denied.", "<u>1,273</u> applications decided today: <u>1,258</u> certified, <u>2</u> denied."],
    ["9 in 10 within 359 days, 43% sooner.", "<u>9 in 10</u> within <u>359 days</u>, <u>43%</u> sooner."],
    ["USCIS posts 8 to 10.5 months, and pays $120,000.", "USCIS posts <u>8 to 10.5 months</u>, and pays <u>$120,000</u>."],
    ["Creating cases USCIS sent on December 1, 2026.", "Creating cases USCIS sent on <u>December 1, 2026</u>."],
    // Names, and how fresh a reading is, stay plain.
    ["Approved by form: I-485 230, I-129 (H-1B) 12.", "Approved by form: I-485 <u>230</u>, I-129 (H-1B) <u>12</u>."],
    ["DOL is now deciding cases filed in May 2026, by our check of December 21, 2026.", "DOL is now deciding cases filed in <u>May 2026</u>, by our check of December 21, 2026."],
    ["Sunday, December 6: 14 applications decided.", "Sunday, December 6: <u>14</u> applications decided."],
    ["An EB-2 case at 221(g) in 2026, G-100-26123-456789.", "An EB-2 case at 221(g) in 2026, G-100-26123-456789."],
    ["Checked December 21 at 97 days.", "Checked December 21 at <u>97 days</u>."],
    ["2026 months is long, and 2,026 cases is a count.", "<u>2026 months</u> is long, and <u>2,026</u> cases is a count."],
  ])("%s", (line, want) => expect(underlineFigures(line)).toBe(want));

  it("marks an answer's lines, never its heading, its links or its escaped characters", () => {
    const html = partHtml({ title: "H-2A and 3 more", lines: ["AT&T & 12 others <5 days>"], links: [{ label: "All 40", url: "https://permtracker.app/x?a=1&b=22" }] });
    expect(html).toBe(
      '<b>H-2A and 3 more</b>\nAT&amp;T &amp; <u>12</u> others &lt;<u>5 days</u>&gt;\n<a href="https://permtracker.app/x?a=1&amp;b=22">All 40</a>',
    );
  });

  it("underlines an alert's new status, and the figures of an alert made of them", () => {
    const said = (text: string, figures?: true) => answerEntities(text, figures).map((e) => text.slice(e.offset, e.offset + e.length));
    const move = "DOL's status for PERM case G-100-26123-456789 has changed.\n\nWas: Analyst Review\nNow: Certified\n\nYou have 180 days.";
    expect(said(move)).toEqual(["Certified"]);
    expect(said("IOE09366 moved\n\n12 more approved, 1,204 in all.\nNow: 43% decided", true)).toEqual(["12", "1,204", "43% decided"]);
    expect(answerEntities("You're set.")).toEqual([]);
  });
});
