import { describe, expect, it } from "vitest";

import type { ProcessingTimesSnapshot } from "@/lib/db/processingTimes";
import { formFollow } from "@/lib/monthFollow";
import { queueMonths } from "@/lib/queueMonths";
import type { SampleMonthsDoc } from "@convex/lib/sampleMonths";

const table = (perm: string | null) =>
  ({
    permAsOf: "2026-12-05",
    permQueues: [{ queue: "Analyst Review", priorityDate: perm }],
    pwdAsOf: "2026-11-30",
    pwdQueues: [
      { program: "PERM", oewsReceiptDate: "2026-08", nonOewsReceiptDate: null },
      { program: "H-1B", oewsReceiptDate: "2026-07", nonOewsReceiptDate: "2026-06" },
    ],
  }) as unknown as ProcessingTimesSnapshot;
const line = (month: string) => ({ month, asOf: "2026-12-26", decided: 40, total: 100 }) as unknown as Parameters<typeof queueMonths>[1];

describe("the month a DOL alert's form answers with", () => {
  it("is whichever reading is further along for PERM, as the alert fires on either", () => {
    expect(queueMonths(table("2026-04"), line("2026-05")).perm).toEqual({ month: "2026-05", standing: "DOL is on May 2026, by our check of its case status on December 26, 2026." });
    expect(queueMonths(table("2026-06"), line("2026-05")).perm?.standing).toBe("DOL is on June 2026, by its own table of December 5, 2026.");
    expect(queueMonths(table(null), line("2026-05")).perm?.month).toBe("2026-05");
  });

  it("names each wage queue's own month, and leaves out one DOL prints none for", () => {
    const at = queueMonths(table("2026-04"), null);
    expect(at["pwd-oews"]?.month).toBe("2026-08");
    expect(at["h1b-nonoews"]?.month).toBe("2026-06");
    expect(at["pwd-nonoews"]).toBeUndefined();
    expect(at["h2b-oews"]).toBeUndefined();
    expect(queueMonths(null, null)).toEqual({});
  });
});

describe("the month a USCIS form's picker answers with", () => {
  const group = (share: number, counted: number) => ({ share, count: Math.round(share * counted), low: share, high: share, estimated: 0 });
  const month = (approved: number, counted: number) => ({
    "I-765": {
      counted, walked_cases: 0, drawn_cases: counted, rest_unknown: false, rest_share: null,
      groups: { approved: group(approved, counted), waiting: group(1 - approved, counted) },
    },
  });
  const doc = { as_of: "2026-12-26", groups: [], by_month: { "2026-08": month(0.6, 200), "2026-10": month(0.09, 200), "2026-11": month(0.05, 12) } } as unknown as SampleMonthsDoc;

  it("says the reached month and each later month's decided share, never on a handful of cases", () => {
    const follow = formFollow(doc, "I-765");
    expect(follow?.months).toEqual(["2026-11", "2026-10"]);
    expect(follow?.standing).toBe("USCIS has reached August 2026, by our checks of December 26, 2026.");
    expect(follow?.decided).toEqual({ "2026-10": "9%" });
  });

  it("offers nothing for a form nobody can follow", () => {
    expect(formFollow(doc, "I-589")).toBeNull();
  });
});
