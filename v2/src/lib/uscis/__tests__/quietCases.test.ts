import { describe, expect, it } from "vitest";

import { quietCases, waitingSince } from "@/lib/uscis/quietCases";
import type { NearestUpdates } from "@/lib/updateFigures";

const filed = (id: string, more: object = {}) => ({ _id: id, i485FilingDate: "2026-01-10", ...more });
const cases = [filed("a"), filed("b"), filed("c", { caseBasis: "asylum" }), filed("d", { i485ApprovalDate: "2026-10-01" })];
const last = [
  { caseId: "a", lastOn: "2026-11-01" },
  { caseId: "b", lastOn: "2026-12-20" },
  { caseId: "c", lastOn: "2026-01-20" },
  { caseId: "d", lastOn: "2026-01-20" },
  { caseId: "gone", lastOn: "2026-01-20" },
];

describe("cases quiet longer than usual", () => {
  const waiting = waitingSince(cases, last, "2026-12-30");

  it("judges only a waiting filing, never an asylum, decided or unknown case", () => {
    expect(waiting.map((w) => [w.caseId, w.days])).toEqual([["a", 59], ["b", 10]]);
  });

  it("lists those past the time three in four gaps fell within, and nothing for a group with no gaps", () => {
    const near = { group: "all", figures: { gap: { n: 40, p25: 6, median: 14, p75: 29 } } } as NearestUpdates;
    expect(quietCases(waiting, new Map([[waiting[0]!.query, near]]))).toEqual([{ caseId: "a", days: 59, usual: 29, group: "all" }]);
    expect(quietCases(waiting, new Map())).toEqual([]);
  });
});
