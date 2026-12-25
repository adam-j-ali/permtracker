import { describe, expect, it } from "vitest";

import { validateTimeline } from "@/lib/communityTimeline";
import { pictureWords } from "@/lib/pictureFrame";
import { picturesFromAccount, picturesFromTimeline } from "@/lib/timelinePicture";
import { laborCards, layoutTogether, togetherAlt, togetherOf } from "@/lib/timelineTogether";

const TODAY = "2026-12-24";
const cardsOf = (input: Record<string, string>) => {
  const checked = validateTimeline({ category: "eb2", country: "row", route: "adjustment", ...input });
  if (!checked.ok) throw new Error(checked.message);
  return picturesFromTimeline(checked.value, TODAY);
};

describe("a road's forms on one line of days", () => {
  const cards = cardsOf({ i485FiledOn: "2025-10-03", eadOn: "2026-02-18", greenCardOn: "2026-07-06" });

  it("draws a bar for each form filed together, and every step with its day number", () => {
    const t = togetherOf(cards)!;
    expect(t).toMatchObject({ from: "2025-10-03", to: "2026-07-06", days: 276, decided: true });
    expect(t.bars.map((b) => [b.form, b.days, b.decided, b.withI485])).toEqual([
      ["I-485", 276, true, false],
      ["I-765", 138, true, true],
    ]);
    expect(t.steps.map((s) => [s.day, s.forms.join("+"), s.label])).toEqual([
      [0, "I-485", "Filed"],
      [138, "I-765", "Approved"],
      [276, "I-485", "Approved"],
    ]);
    const words = pictureWords(layoutTogether(t));
    expect(words).toContain("The I-765 is counted from the I-485's filing.");
    expect(words).toContain("Day 138");
    expect(words).toMatch(/^[\x20-\x7e]*$/);
    expect(togetherAlt(t)).toContain("I-765 took 138 days");
  });

  it("starts at the wage request on a saved case, and says a form is still waiting", () => {
    const labor = laborCards({ pwdFilingDate: "2024-01-10", pwdDeterminationDate: "2024-07-01", eta9089FilingDate: "2024-10-15", eta9089CertificationDate: "2026-02-20", caseStatus: "i140" }, TODAY);
    const t = togetherOf([...labor, ...cardsOf({ i140FiledOn: "2026-04-01" })])!;
    expect(t.from).toBe("2024-01-10");
    expect(t.decided).toBe(false);
    expect(t.bars.map((b) => [b.form, b.decided])).toEqual([["Wage", true], ["PERM", true], ["I-140", false]]);
    expect(pictureWords(layoutTogether(t))).toContain("days so far");
  });

  it("never calls a labor step waiting once the case is past it or closed", () => {
    const filed = { eta9089FilingDate: "2024-10-15" };
    expect(laborCards({ ...filed, caseStatus: "eta9089" }, TODAY)).toHaveLength(1);
    expect(laborCards({ ...filed, caseStatus: "closed" }, TODAY)).toEqual([]);
    expect(laborCards({ ...filed, caseStatus: "i140" }, TODAY)).toEqual([]);
  });

  it("leaves one form to its own picture, and never draws a receipt number", () => {
    expect(togetherOf(cards.slice(0, 1))).toBeNull();
    const account = picturesFromAccount(
      ["i485", "i765"].map((form) => ({ receipt: "IOE0000000012", formLabel: form === "i485" ? "I-485" : "I-765", form: form as "i485", center: "NBC", receivedOn: "2026-01-12", updates: [{ on: "2026-01-14", code: "IAF" }] })),
      TODAY,
    );
    const t = togetherOf(account)!;
    expect(t.steps).toHaveLength(1);
    expect(t.steps[0]!.forms).toEqual(["I-485", "I-765"]);
    expect(pictureWords(layoutTogether(t))).not.toMatch(/IOE|0000/);
  });

  it("keeps every word inside the card", () => {
    const long = cardsOf({ i140FiledOn: "2021-01-05", i140ApprovedOn: "2021-01-20", i485FiledOn: "2025-10-03", biometricsOn: "2025-11-02", eadOn: "2026-02-18", apOn: "2026-02-18" });
    const layout = layoutTogether(togetherOf(long)!);
    for (const o of layout.ops) if (o.op === "rect" && o.w < 1080) expect(o.x + o.w).toBeLessThanOrEqual(1080);
    for (const o of layout.ops) expect(o.op === "text" ? o.x : 0).toBeGreaterThanOrEqual(0);
  });
});
