import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { asylumCourtClock } from "@/lib/asylumCourtClock";
import { AsylumCourtClockNote } from "../AsylumCourtClockNote";

const TODAY = "2026-12-22";
const at = (date: string, adjournment?: string) => ({ id: `hearing-1-${date}`, date, kind: "master" as const, ...(adjournment ? { adjournment } : {}) });
const text = (input: Partial<Parameters<typeof asylumCourtClock>[0]>) => {
  const clock = asylumCourtClock({ filedOn: "2026-01-10", today: TODAY, hearings: [], ...input })!;
  const onAddCodes = vi.fn();
  const { container } = render(<AsylumCourtClockNote clock={clock} onAddCodes={onAddCodes} />);
  return { onAddCodes, said: container.textContent!.replace(/[\u00a0\u2060]/g, (c) => (c === "\u00a0" ? " " : "")).replace(/\u2011/g, "-"), container };
};

describe("the court clock, in words", () => {
  it("names the hearings it needs a code for, and opens them", () => {
    const { said, onAddCodes } = text({ hearings: [at("2026-03-02")] });
    expect(said).toContain("We can't count your work permit days yet. Add the adjournment code for the hearing on March 2, 2026.");
    fireEvent.click(screen.getByRole("button", { name: "Add the codes" }));
    expect(onAddCodes).toHaveBeenCalledOnce();
  });

  it("says where it stopped and what's left, with no day to promise", () => {
    const { said } = text({ hearings: [at("2026-03-01", "01")] });
    expect(said).toContain("By our count your clock stopped at 50 days, at the hearing on March 1, 2026. Once a hearing's code runs it again, it's 100 days to filing Form I-765 and 130 days to a card.");
    expect(said).toContain("800-898-7180");
  });

  it("gives both days while it runs", () => {
    const { said } = text({ today: "2026-03-01", hearings: [at("2026-02-10", "17")] });
    expect(said).toContain("By our count your clock is at 50 days. You can file Form I-765 from Tuesday, June 9, 2026. A card can be issued from Thursday, July 9, 2026.");
  });

  it("stops at the decision, and after a remand counts the appeal, says what to send and where the notice differs", () => {
    expect(text({ decidedOn: "2026-05-01" }).said).toContain("Your work permit clock stopped at 111 days, when the judge decided the case on May 1, 2026.");
    const { said } = text({ decidedOn: "2026-05-01", remandedOn: "2026-10-01" });
    // 111 before the decision, 153 on appeal, 82 since.
    expect(said).toContain("By our count your clock is at 346 days, so you can file Form I-765 for a work permit.");
    expect(said).toContain("That includes 153 days on appeal: send USCIS the remand order with your I-765.");
    expect(said).toContain("If a US Court of Appeals sent the case back");
    expect(said).not.toContain("800-898-7180");
  });
});
