import { describe, expect, it } from "vitest";

import { STOP, bandCards, stopAnswer, trendWords } from "../EverythingBand";
import type { OfficialHeadline } from "@/lib/db/officialHeadlines";

const h = (label: string): OfficialHeadline => ({ value: "1", label, note: "n", when: "w", href: "/x", kind: "official" });

describe("the homepage's every-program band", () => {
  it("puts every step in the order a case meets them, the H-1B before the wage request", () => {
    const all = { pwd: h("a"), perm: h("b"), h1b: h("c"), i140: h("d"), i485: h("e"), consular: h("f") };
    expect(bandCards(all, h("bulletin"), h("day")).map((c) => c.key)).toEqual([
      "h1b", "pwd", "perm", "i140", "bulletin", "i485", "consular", "uscis-day",
    ]);
  });

  it("leaves out a program whose figure couldn't be read, never drawing it empty", () => {
    expect(bandCards({ perm: h("b") }, null, null).map((c) => c.key)).toEqual(["perm"]);
  });

  it("names every stop the road can draw, the two with no step group included", () => {
    const all = { pwd: h("a"), perm: h("b"), h1b: h("c"), i140: h("d"), i485: h("e"), consular: h("f") };
    for (const c of bandCards(all, h("bulletin"), h("day"))) expect(STOP[c.key]?.name, c.key).toBeTruthy();
    expect([STOP.bulletin!.name, STOP["uscis-day"]!.name]).toEqual(["Visa bulletin", "USCIS today"]);
  });

  it("answers the wage request's question with DOL's wait when it has one, every other stop with its figure", () => {
    const withWait = { ...h("waiting"), span: { days: 99, steps: ["pwd"], name: "DOL's wait now", value: "99 days" } };
    const [pwd, perm] = bandCards({ pwd: withWait, perm: h("pending") }, null, null);
    expect(stopAnswer(pwd!)).toEqual({ value: "99 days", label: "DOL's wait now" });
    expect(stopAnswer(perm!)).toEqual({ value: perm!.h.value, label: perm!.h.label, trend: undefined });
    for (const key of Object.keys(STOP)) expect(STOP[key]!.question.endsWith("?"), key).toBe(true);
  });

  it("says a trend in words over the exact span it covers, good or bad for a person waiting", () => {
    const month = (points: number[]) => ({ points, goodWhen: "down" as const, per: "month" as const });
    const thirteen = [100, ...Array(11).fill(100), 50];
    expect(trendWords(month(thirteen))).toEqual({ words: "Down 50% from a year ago", tone: "good" });
    expect(trendWords(month([100, 150, 200]))).toEqual({ words: "Up 100% from 2 months ago", tone: "bad" });
    expect(trendWords({ points: Array(9).fill(4).map((v, i) => v + i * 0.001), goodWhen: "down", per: "quarter" })).toEqual({
      words: "About the same as two years ago",
      tone: "flat",
    });
  });

  it("answers PERM with its median wait when the trend reads one", () => {
    const wait = { value: "8.0 months", label: "The median wait of the cases DOL decided in December 2026" };
    const [perm] = bandCards({ perm: { ...h("pending"), wait } }, null, null);
    expect(stopAnswer(perm!)).toEqual(wait);
  });
});
