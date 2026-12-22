import { describe, expect, it } from "vitest";

import type { ActivityDay } from "@/lib/activityStats";
import { decisionViews } from "@/lib/decisionPeriods";
import { packViews, unpackViews } from "@/lib/decisionPeriodsPack";
import { addDaysToISO } from "@convex/lib/dateValidation";

/** Both records over three years with holes, the shutdown and a year's end in them. */
function days(from: string, to: string, skip: number): ActivityDay[] {
  const out: ActivityDay[] = [];
  let n = 0;
  for (let date = from; date <= to; date = addDaysToISO(date, 1), n += 1) {
    if (n % skip === 0) continue;
    out.push({ date, total: (n % 90) + 3, certified: n % 90, denied: 2, withdrawn: 1 });
  }
  return out;
}

describe("the decisions chart's periods", () => {
  it("come back from their packed form exactly as they were counted", () => {
    const views = decisionViews(days("2024-01-01", "2026-06-30", 11), days("2026-05-01", "2026-12-21", 13), "2026-12-22");
    const travelled = JSON.parse(JSON.stringify(packViews(views)));
    expect(unpackViews(travelled)).toEqual(views);
    expect(JSON.stringify(travelled).length).toBeLessThan(JSON.stringify(views).length / 2);
  });
});
