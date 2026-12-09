import { describe, expect, it } from "vitest";

import { STOP, bandCards } from "../EverythingBand";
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
});
