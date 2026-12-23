import { describe, expect, it } from "vitest";

import { jobOrderView, parseJobOrderTiming } from "../jobOrderTiming";

const DOC = { from: "2026-11-23", to: "2026-12-22", daysToApproval: { n: 4000, p10: 1, p25: 1, p50: 4, p75: 5, p90: 12 } };
const timing = parseJobOrderTiming(JSON.stringify(DOC));
const view = (over: object = {}) => jobOrderView({ status: "IN PROCESS", filed: "2026-12-10T21:00:00Z", today: "2026-12-12", timing, ...over });

describe("a job order's approval dates", () => {
  it("counts the middle half from the filing day", () => {
    expect(view()).toMatchObject({ early: "2026-12-11", late: "2026-12-15", pastMiddle: false, pastMost: false });
  });

  it("says a wait is past the middle half, then past nine in ten, only after that day ends", () => {
    expect(view({ today: "2026-12-15" })).toMatchObject({ pastMiddle: false });
    expect(view({ today: "2026-12-22" })).toMatchObject({ pastMiddle: true, pastMost: false });
    expect(view({ today: "2026-12-23" })).toMatchObject({ pastMost: true });
  });

  it("dates nothing for a job order DOL has acted on, with no filing day, or with no figures", () => {
    for (const status of ["NOD ISSUED", "AVAILABLE FOR 9142A LINKING", "APPROVED"]) expect(view({ status })).toBeNull();
    expect(view({ filed: null })).toBeNull();
    expect(view({ timing: parseJobOrderTiming("{}") })).toBeNull();
    expect(parseJobOrderTiming("not json")).toBeNull();
  });
});
