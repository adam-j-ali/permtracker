import { describe, expect, it } from "vitest";

import {
  DECISIONS_PER,
  decisionsFormFields,
  decisionsHref,
  monthsNewestFirst,
  isDecisionMove,
  maskReceipt,
  pickDecisions,
  readDecisionsAsk,
  type DecisionRow,
} from "../uscisDecisions";

const DAYS = ["2026-12-05", "2026-12-04", "2026-12-03"];
const SPANS = {
  IOE00000: { _received_from: "2026-11-03", _received_to: "2026-11-04" },
  EAC35123: { _received_from: "2026-10-30", _received_to: "2026-11-01" },
};
const row = (receipt: string, grp: string, form: string, status = "Case Was Approved"): DecisionRow => ({ receipt, grp, form, status });
const ROWS: DecisionRow[] = [
  // Safe numbers only (the repository is public): the IOE00000000 family, and service centers' fiscal year 35.
  row("IOE0000000001", "approved", "I-131"),
  row("IOE0000000002", "approved", "I-765"),
  row("IOE0000000003", "denied", "I-131", "Case Was Denied"),
  row("EAC3512300004", "approved", "I-131"),
  row("EAC3512300005", "rfe", "I-485", "Request for Additional Evidence Was Sent"),
  row("LIN3590000006", "approved", "I-140"),
];

describe("maskReceipt", () => {
  it("keeps the block and hides the last four digits, as the list shows every number", () => {
    expect(maskReceipt("IOE0000000012")).toBe("IOE000000****");
    expect(maskReceipt("LIN3590012345")).toBe("LIN359001****");
  });
});

describe("readDecisionsAsk", () => {
  it("reads the newest day by default, approved first, and refuses anything it doesn't know", () => {
    expect(readDecisionsAsk({}, DAYS)).toEqual({ day: "2026-12-05", group: "approved", form: null, center: null, month: null, page: 1, per: DECISIONS_PER[0] });
    const got = readDecisionsAsk({ day: "2026-12-04", group: "denied", form: "I-131", center: "ioe", month: "2026-11", page: "2", per: "50" }, DAYS);
    expect(got).toEqual({ day: "2026-12-04", group: "denied", form: "I-131", center: "IOE", month: "2026-11", page: 2, per: 50 });
    const junk = readDecisionsAsk({ day: "2026-01-01", group: "nope", form: "<script>", center: "XYZ1", month: "11/2026", page: "-3", per: "9999" }, DAYS);
    expect(junk).toEqual({ day: "2026-12-05", group: "approved", form: null, center: null, month: null, page: 1, per: DECISIONS_PER[0] });
  });

  it("takes `all` for every decision", () => {
    expect(readDecisionsAsk({ group: "all" }, DAYS).group).toBe("all");
  });
});

describe("pickDecisions", () => {
  it("filters by group, form, center and receipt month, and pages the rest", () => {
    const ask = readDecisionsAsk({ form: "I-131" }, DAYS);
    const got = pickDecisions(ROWS, ask, SPANS);
    expect(got.total).toBe(2);
    expect(got.rows.map((r) => r.shown)).toEqual(["EAC351230****", "IOE000000****"]);
    expect(got.rows[1]).toMatchObject({ block: "IOE00000", form: "I-131", grp: "approved", receivedFrom: "2026-11-03", receivedTo: "2026-11-04" });
    expect(pickDecisions(ROWS, readDecisionsAsk({ month: "2026-11" }, DAYS), SPANS).total).toBe(3);
    expect(pickDecisions(ROWS, readDecisionsAsk({ center: "LIN" }, DAYS), SPANS).rows.map((r) => r.form)).toEqual(["I-140"]);
  });

  it("counts each choice with the other filters applied, so a choice's count is what picking it shows", () => {
    const got = pickDecisions(ROWS, readDecisionsAsk({ form: "I-131" }, DAYS), SPANS);
    expect(got.counts.group).toEqual({ approved: 2, denied: 1 });
    expect(got.counts.form).toEqual({ "I-131": 2, "I-765": 1, "I-140": 1 });
    expect(got.counts.center).toEqual({ EAC: 1, IOE: 1 });
    expect(got.counts.all).toBe(3);
  });

  it("never sends a whole receipt number", () => {
    const text = JSON.stringify(pickDecisions(ROWS, readDecisionsAsk({ group: "all", per: "100" }, DAYS), SPANS));
    expect(text).not.toMatch(/[A-Z]{3}\d{10}/);
  });

  it("clamps a page past the end to the last page", () => {
    const got = pickDecisions(ROWS, readDecisionsAsk({ page: "40" }, DAYS), SPANS);
    expect(got.page).toBe(1);
    expect(got.pages).toBe(1);
  });
});

describe("decisionsHref", () => {
  it("writes only what differs from the defaults, so the plain page has one address", () => {
    const base = readDecisionsAsk({}, DAYS);
    expect(decisionsHref(base, {}, DAYS)).toBe("/uscis-decisions");
    expect(decisionsHref(base, { form: "I-131", page: 2 }, DAYS)).toBe("/uscis-decisions?form=I-131&page=2");
    expect(decisionsHref(base, { day: "2026-12-04" }, DAYS)).toBe("/uscis-decisions?day=2026-12-04");
    // A new filter starts at page 1.
    expect(decisionsHref({ ...base, page: 3 }, { center: "IOE" }, DAYS)).toBe("/uscis-decisions?center=IOE");
  });
});

describe("isDecisionMove", () => {
  it("counts a move into a decision, never a later notice inside the same one", () => {
    // "Card Was Mailed To Me" after "Case Was Approved" is no new approval: 3,325 of 8,063 on Dec 5 2026.
    expect(isDecisionMove("approved", "approved")).toBe(false);
    expect(isDecisionMove("waiting", "approved")).toBe(true);
    expect(isDecisionMove("rfe", "approved")).toBe(true);
    expect(isDecisionMove(null, "denied")).toBe(true);
  });
});


describe("the month form (any receipt month, not only the six busiest)", () => {
  it("carries the other choices as hidden fields, from the same rule as the links, and starts at page 1", () => {
    const base = readDecisionsAsk({}, DAYS);
    expect(decisionsFormFields(base, DAYS)).toEqual([]);
    const asked = { ...base, day: "2026-12-04", group: "denied" as const, center: "IOE", month: "2026-03", page: 4 };
    expect(decisionsFormFields(asked, DAYS)).toEqual([["day", "2026-12-04"], ["group", "denied"], ["center", "IOE"]]);
  });

  it("lists every month with a decision, newest first", () => {
    expect(monthsNewestFirst({ "2026-10": 40, "2025-03": 2, "2026-11": 900 })).toEqual(["2026-11", "2026-10", "2025-03"]);
  });
});
