import { describe, expect, it } from "vitest";
import { mainPath, type NextStatusesDoc } from "@/lib/uscisNext";

const doc = (entries: NextStatusesDoc["entries"]): NextStatusesDoc => ({ as_of: "2026-12-19", from: "2026-11-29", days: 20, window: 90, floor: 30, entries });
const s = (status: string, n: number) => ({ status, n, timed: n, median: 10 });

describe("a form's usual road", () => {
  it("follows the commonest next status from the form's own moves, never 'any other', and stops where its moves stop", () => {
    const steps = mainPath(
      doc([
        { form: "I-130", status: "Case Was Received", moves: 100, timed: 100, next: [s("", 60), s("Interview Was Scheduled", 30), s("Case Approved", 10)] },
        { form: "I-130", status: "Interview Was Scheduled", moves: 50, timed: 50, next: [s("Case Approved", 40), s("Case Was Received", 10)] },
        { form: "I-130", status: "Case Approved", moves: 40, timed: 40, next: [s("Case Was Sent To The Department of State", 39)] },
        { form: null, status: "Case Was Sent To The Department of State", moves: 40, timed: 40, next: [s("Case Approved", 40)] },
      ]),
      "I-130",
      "Case Was Received",
    );
    expect(steps.map((x) => x.status)).toEqual([
      "Case Was Received",
      "Interview Was Scheduled",
      "Case Approved",
      "Case Was Sent To The Department of State",
    ]);
    expect(steps[1]).toMatchObject({ n: 30, of: 100 });
    expect(steps[1]!.others.map((o) => o.status)).toEqual(["", "Case Approved"]);
  });

  it("draws nothing for a form with no moves of its own", () => {
    expect(mainPath(doc([]), "I-130", "Case Was Received")).toEqual([]);
  });
});
