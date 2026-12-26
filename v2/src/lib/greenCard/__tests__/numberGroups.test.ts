import { describe, expect, it } from "vitest";

import { compareBrief, type HomeNumber } from "../home";
import { numberGroups } from "../numberGroups";

const n = (key: string, caseId: string | null, title: string | null): HomeNumber => ({
  key, caseId, kind: "receipt", form: "I-485", number: key, status: null, grp: null, since: null, insight: null, alert: "off", href: "/", whose: title ? { title, named: false } : null,
});

describe("numberGroups", () => {
  it("puts the case the home answers for first and receipts only followed last", () => {
    const got = numberGroups([n("a", "h1b", "Your H-1B"), n("b", null, null), n("c", "me", "Your green card through a job"), n("d", "h1b", "Your H-1B")], "me");
    expect(got.map((g) => [g.whose?.title ?? null, g.numbers.map((x) => x.key)])).toEqual([
      ["Your green card through a job", ["c"]],
      ["Your H-1B", ["a", "d"]],
      [null, ["b"]],
    ]);
  });

  it("keeps two cases with one name apart", () => {
    expect(numberGroups([n("a", "kid1", "Your child's case"), n("b", "kid2", "Your child's case")], "me")).toHaveLength(2);
  });

  it("is one unnamed list for one case, and nothing for none", () => {
    expect(numberGroups([n("a", "me", null), n("b", null, null)], "me")).toMatchObject([{ whose: null, numbers: [{ key: "a" }, { key: "b" }] }]);
    expect(numberGroups([], "me")).toEqual([]);
  });
});

describe("compareBrief", () => {
  const range = { kind: "range", low: 219, high: 231, of: "" } as const;
  const within = { kind: "within", limitDays: 300, text: "10 months", of: "" } as const;
  const brief = (days: number, usual: typeof range | typeof within, decided = false) => compareBrief({ days: [days, days], decided }, usual);

  it("agrees with the long sentence on where the days fall", () => {
    expect(brief(194, range)).toEqual({ words: "194 days in, short of the usual time", past: false });
    expect(brief(225, range)).toEqual({ words: "225 days in, within the usual time", past: false });
    expect(brief(1210, range)).toEqual({ words: "1,210 days in, past the usual time", past: true });
    expect(brief(299, within)).toEqual({ words: "299 days in, within the usual time", past: false });
    expect(brief(301, within).past).toBe(true);
  });

  it("says only how long a decided one took", () => {
    expect(brief(600, range, true)).toEqual({ words: "Decided in 600 days", past: false });
  });
});
