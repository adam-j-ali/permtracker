import { describe, expect, it } from "vitest";

import { USCIS_STATUS_GROUPS } from "@/lib/uscis/statusGroups";
import { CARD_STEPS, cardStepPicked, withCardStep } from "../cardSteps";

describe("the card's steps as search ticks", () => {
  it("names only titles USCIS prints", () => {
    const printed = new Set(USCIS_STATUS_GROUPS.flatMap((g) => g.titles.map((t) => t.toUpperCase())));
    expect(CARD_STEPS.flatMap((s) => s.titles).filter((t) => !printed.has(t))).toEqual([]);
  });

  it("asks for receipts when picked, and leaves other picks alone when dropped", () => {
    const on = withCardStep({ statuses: ["CASE WAS APPROVED"], programs: [] }, CARD_STEPS[0]);
    expect(on.programs).toEqual(["uscis"]);
    expect(cardStepPicked(on.statuses, CARD_STEPS[0])).toBe(true);
    expect(withCardStep(on, CARD_STEPS[0])).toEqual({ statuses: ["CASE WAS APPROVED"], programs: ["uscis"] });
  });
});
