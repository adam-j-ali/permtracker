import { describe, expect, it } from "vitest";

import { quizSection } from "../dailyReportCompose";

const facts = (days: Array<{ day: string; finished: number; qualified: number; left?: number; leftAt?: Record<string, number> }>) =>
  ({ quiz: { days, yesterday: "2026-12-20" } }) as unknown as Parameters<typeof quizSection>[0];

describe("the morning report's quiz line", () => {
  it("says yesterday's finished quizzes and the share that fit a category, beside the week's", () => {
    const s = quizSection(facts([
      { day: "2026-12-18", finished: 6, qualified: 1 },
      { day: "2026-12-20", finished: 4, qualified: 2 },
    ]))!;
    expect(s.summary).toBe("Yesterday 4 finished, 2 fit a category (50%)");
    expect(s.lines![0]).toContain("Last 7 days: 10 finished, 3 fit a category (30%)");
  });

  it("adds where people left before the result, the most first, and says nothing of it when none left", () => {
    const s = quizSection(facts([
      { day: "2026-12-19", finished: 2, qualified: 1, left: 3, leftAt: { qualification: 2, sponsor: 1 } },
      { day: "2026-12-20", finished: 1, qualified: 0, left: 2, leftAt: { qualification: 1, statements: 1 } },
    ]))!;
    expect(s.lines).toContain("Left before the result after answering: 5 (3 at what they hold, 1 at who would sponsor them, 1 at the statements).");
    expect(quizSection(facts([{ day: "2026-12-20", finished: 1, qualified: 0 }]))!.lines).toHaveLength(1);
  });

  it("says nothing when nobody finished one all week", () => {
    expect(quizSection(facts([]))).toBeNull();
    expect(quizSection({} as Parameters<typeof quizSection>[0])).toBeNull();
  });

  it("names a quiet yesterday plainly when the week had some", () => {
    expect(quizSection(facts([{ day: "2026-12-17", finished: 3, qualified: 0 }]))!.summary).toBe("Yesterday 0 finished, 0 fit a category (none)");
  });
});
