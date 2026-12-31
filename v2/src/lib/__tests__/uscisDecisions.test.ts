import { describe, expect, it } from "vitest";

import { weekdayBars, weekdaySentence } from "@/lib/uscisWeekdays";
import {
  DECISIONS_PER,
  decisionsFormFields,
  decisionsHref,
  goneDay,
  monthsNewestFirst,
  isDecisionMove,
  openingDay,
  maskReceipt,
  pickDecisions,
  quietDays,
  quietDaysSentence,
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
    const plain = { sort: "receipt", desc: false };
    expect(readDecisionsAsk({}, DAYS)).toEqual({ day: "2026-12-05", group: "approved", form: null, center: null, month: null, ...plain, page: 1, per: DECISIONS_PER[0] });
    const got = readDecisionsAsk({ day: "2026-12-04", group: "denied", form: "I-131", center: "ioe", month: "2026-11", page: "2", per: "50" }, DAYS);
    expect(got).toEqual({ day: "2026-12-04", group: "denied", form: "I-131", center: "IOE", month: "2026-11", ...plain, page: 2, per: 50 });
    const junk = readDecisionsAsk({ day: "2026-01-01", group: "nope", form: "<script>", center: "XYZ1", month: "11/2026", sort: "drop", page: "-3", per: "9999" }, DAYS);
    expect(junk).toEqual({ day: "2026-12-05", group: "approved", form: null, center: null, month: null, ...plain, page: 1, per: DECISIONS_PER[0] });
  });

  it("takes any form name USCIS prints, so a chip drawn from the day's own forms is never refused", () => {
    expect(readDecisionsAsk({ form: "i-129cw" }, DAYS).form).toBe("I-129CW");
    expect(readDecisionsAsk({ form: "I-90" }, DAYS).form).toBe("I-90");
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

  it("orders every kept row before the page is cut, a row missing the column last either way, and drops none", () => {
    const every = (q: Record<string, string>) => {
      const ask = readDecisionsAsk({ group: "all", per: "25", ...q }, DAYS);
      return pickDecisions(ROWS, { ...ask, per: 2 }, SPANS);
    };
    for (const sort of ["receipt", "form", "decision", "received"]) {
      for (const dir of ["asc", "desc"]) {
        const first = every({ sort, dir });
        const shown = Array.from({ length: first.pages }, (_, i) => every({ sort, dir, page: String(i + 1) }).rows.map((r) => r.shown));
        expect(shown.flat().sort(), `${sort} ${dir}`).toEqual(ROWS.map((r) => `${r.receipt.slice(0, 9)}****`).sort());
      }
    }
    // Received: the two online numbers' block was received after the paper block; LIN has no span and sorts last.
    const newest = pickDecisions(ROWS, readDecisionsAsk({ group: "all", sort: "received", per: "25" }, DAYS), SPANS);
    expect(newest.rows.map((r) => r.receivedFrom)).toEqual(["2026-11-03", "2026-11-03", "2026-11-03", "2026-10-30", "2026-10-30", null]);
    const oldest = pickDecisions(ROWS, readDecisionsAsk({ group: "all", sort: "received", dir: "asc", per: "25" }, DAYS), SPANS);
    expect(oldest.rows.at(-1)?.receivedFrom).toBeNull();
  });

  it("clamps a page past the end to the last page", () => {
    const got = pickDecisions(ROWS, readDecisionsAsk({ page: "40" }, DAYS), SPANS);
    expect(got.page).toBe(1);
    expect(got.pages).toBe(1);
  });
});

describe("openingDay", () => {
  // Wed Dec 23 back to Thu Dec 17, 2026.
  const WEEK = ["2026-12-23", "2026-12-22", "2026-12-21", "2026-12-20", "2026-12-19", "2026-12-18", "2026-12-17"];

  it("is the newest working day whose decisions have all turned up", () => {
    expect(openingDay(WEEK, "2026-12-19")).toBe("2026-12-18");
    expect(openingDay(WEEK, "2026-12-21")).toBe("2026-12-21");
  });

  it("is a finished weekend day when no finished working day is listed, and the newest day when none is finished", () => {
    expect(openingDay(["2026-12-21", "2026-12-20"], "2026-12-20")).toBe("2026-12-20");
    expect(openingDay(WEEK, "2026-12-10")).toBe("2026-12-23");
    expect(openingDay(WEEK, null)).toBe("2026-12-23");
    expect(openingDay([], null)).toBe("");
  });

  it("is the plain page, while a pick of the newest day names it", () => {
    const ask = readDecisionsAsk({}, WEEK, "2026-12-18");
    expect(ask.day).toBe("2026-12-18");
    expect(decisionsHref(ask, {}, WEEK, "2026-12-18")).toBe("/uscis-decisions");
    expect(decisionsHref(ask, { day: "2026-12-23" }, WEEK, "2026-12-18")).toBe("/uscis-decisions?day=2026-12-23");
    expect(decisionsHref({ ...ask, day: "2026-12-23" }, {}, WEEK, "2026-12-18")).toBe("/uscis-decisions?day=2026-12-23");
  });
});

describe("decisionsHref", () => {
  it("writes only what differs from the defaults, and names the day once anything is picked", () => {
    const base = readDecisionsAsk({}, DAYS);
    expect(decisionsHref(base, {}, DAYS)).toBe("/uscis-decisions");
    // A link with a choice in it carries its day, even the newest, so it shows the same day when opened later.
    expect(decisionsHref(base, { form: "I-131", page: 2 }, DAYS)).toBe("/uscis-decisions?day=2026-12-05&form=I-131&page=2");
    expect(decisionsHref(base, { day: "2026-12-04" }, DAYS)).toBe("/uscis-decisions?day=2026-12-04");
    expect(decisionsHref(readDecisionsAsk({ day: "2026-12-04" }, DAYS), { day: "2026-12-05" }, DAYS)).toBe("/uscis-decisions?day=2026-12-05");
    // A new filter starts at page 1.
    expect(decisionsHref({ ...base, page: 3 }, { center: "IOE" }, DAYS)).toBe("/uscis-decisions?day=2026-12-05&center=IOE");
    // An order names its direction only when it isn't the column's own first one.
    expect(decisionsHref(base, { sort: "received", desc: true }, DAYS)).toBe("/uscis-decisions?day=2026-12-05&sort=received");
    expect(decisionsHref(base, { sort: "received", desc: false }, DAYS)).toBe("/uscis-decisions?day=2026-12-05&sort=received&dir=asc");
    expect(readDecisionsAsk({ sort: "received" }, DAYS)).toMatchObject({ sort: "received", desc: true });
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
    // Always the day the reader was on, since the plain page may open on another one by the time it's sent.
    expect(decisionsFormFields(base, DAYS)).toEqual([["day", "2026-12-05"]]);
    const asked = { ...base, day: "2026-12-04", group: "denied" as const, center: "IOE", month: "2026-03", page: 4 };
    expect(decisionsFormFields(asked, DAYS)).toEqual([["day", "2026-12-04"], ["group", "denied"], ["center", "IOE"]]);
  });

  it("lists every month with a decision, newest first", () => {
    expect(monthsNewestFirst({ "2026-10": 40, "2025-03": 2, "2026-11": 900 })).toEqual(["2026-11", "2026-10", "2025-03"]);
  });
});

// The day picker lists only days with a decision, so a weekend or a holiday between them would vanish without a word.
describe("the days between the listed ones that had no decision", () => {
  const TODAY = "2026-12-09"; // a Wednesday

  it("names a weekend between two listed days as one weekend", () => {
    const quiet = quietDays(["2026-12-08", "2026-12-07", "2026-12-04", "2026-12-03"], TODAY);
    expect(quiet).toEqual([{ days: ["2026-12-05", "2026-12-06"], words: "the weekend of December 5 and 6" }]);
  });

  it("names a federal holiday by its name, and a weekday by its date alone", () => {
    expect(quietDays(["2026-11-27", "2026-11-25"], TODAY)).toEqual([{ days: ["2026-11-26"], words: "November 26 (Thanksgiving Day)" }]);
    expect(quietDays(["2026-12-04", "2026-12-02"], TODAY)).toEqual([{ days: ["2026-12-03"], words: "December 3" }]);
  });

  it("names a weekend day alone by its weekday, and a weekend across two months by both", () => {
    // Saturday Dec 5 had decisions; Sunday Dec 6 had none.
    expect(quietDays(["2026-12-07", "2026-12-05"], TODAY)).toEqual([{ days: ["2026-12-06"], words: "December 6 (a Sunday)" }]);
    // Saturday Oct 31 and Sunday Nov 1, 2026.
    expect(quietDays(["2026-11-02", "2026-10-30"], TODAY)).toEqual([{ days: ["2026-10-31", "2026-11-01"], words: "the weekend of October 31 and November 1" }]);
  });

  it("lists them newest first, as the picker lists its days", () => {
    const quiet = quietDays(["2026-12-07", "2026-12-04", "2026-12-02"], TODAY);
    expect(quiet.map((q) => q.words)).toEqual(["the weekend of December 5 and 6", "December 3"]);
  });

  // A day's count grows for about two days after it, as the sample comes round to its cases: a day that recent may
  // still fill, so it isn't called empty.
  it("leaves out a day too recent to have filled", () => {
    expect(quietDays(["2026-12-08", "2026-12-06"], TODAY)).toEqual([]);
    expect(quietDays(["2026-12-08", "2026-12-05"], TODAY).map((q) => q.days)).toEqual([["2026-12-06"]]);
  });

  it("says nothing with fewer than two days, or with no gap", () => {
    expect(quietDays([], TODAY)).toEqual([]);
    expect(quietDays(["2026-12-04"], TODAY)).toEqual([]);
    expect(quietDays(["2026-12-04", "2026-12-03"], TODAY)).toEqual([]);
  });

  it("puts them in one sentence, or none", () => {
    expect(quietDaysSentence([])).toBeNull();
    expect(quietDaysSentence(quietDays(["2026-12-07", "2026-12-04"], TODAY))).toBe(
      "No decision on the receipts we check was dated the weekend of December 5 and 6.",
    );
    expect(quietDaysSentence(quietDays(["2026-12-07", "2026-12-04", "2026-12-02"], TODAY))).toBe(
      "No decision on the receipts we check was dated the weekend of December 5 and 6 or December 3.",
    );
    expect(quietDaysSentence(quietDays(["2026-12-07", "2026-12-04", "2026-12-02", "2026-11-30", "2026-11-27", "2026-11-25"], TODAY))).toBe(
      "No decision on the receipts we check was dated the weekend of December 5 and 6, December 3, December 1, the weekend of November 28 and 29 or November 26 (Thanksgiving Day).",
    );
  });
});

describe("a day the page no longer lists", () => {
  it("is named, so the page can say it shows the newest day instead", () => {
    expect(goneDay({ day: "2026-11-20" }, DAYS)).toBe("2026-11-20");
    expect(goneDay({ day: "2026-12-04" }, DAYS)).toBeNull();
    expect(goneDay({ day: "junk" }, DAYS)).toBeNull();
    expect(goneDay({ day: "2026-02-31" }, DAYS)).toBeNull();
    expect(goneDay({}, DAYS)).toBeNull();
  });
});

describe("the receipt month choices", () => {
  it("count a block received across two months in both, as picking either lists it", () => {
    const all = pickDecisions(ROWS, readDecisionsAsk({}, DAYS), SPANS).counts.month;
    for (const month of ["2026-10", "2026-11"]) {
      expect(all[month]).toBe(pickDecisions(ROWS, readDecisionsAsk({ month }, DAYS), SPANS).total);
    }
  });
});

describe("decisions by weekday", () => {
  const forms = { "": Array.from({ length: 7 }, (_, i) => [i === 3 ? 90 : 30, 0] as [number, number]) };
  const doc = { from: "2026-11-30", to: "2026-12-27", days: [4, 4, 4, 4, 3, 4, 4], holidays: ["2026-12-25"], forms };

  it("averages over the days counted, so a Friday lost to a holiday isn't a quiet Friday", () => {
    const bars = weekdayBars(doc, null)!;
    expect(bars.map((b) => b.average)).toEqual([8, 8, 8, 23, 10, 8, 8]);
    expect(weekdaySentence(bars)).toBe("Thursday was the busiest: about 23 decisions on an average one. Sunday was the quietest, at about 8.");
  });

  it("shows nothing from under three weeks", () => {
    expect(weekdayBars({ ...doc, days: [2, 2, 2, 2, 2, 2, 2] }, null)).toBeNull();
  });
});
