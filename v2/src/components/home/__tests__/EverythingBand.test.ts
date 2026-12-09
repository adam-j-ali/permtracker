import { describe, expect, it } from "vitest";

import { bandCards } from "../EverythingBand";
import type { OfficialHeadline } from "@/lib/db/officialHeadlines";

const h = (label: string): OfficialHeadline => ({ value: "1", label, note: "n", when: "w", href: "/x", kind: "official" });

describe("the homepage's every-program band", () => {
  it("puts every program in the order a case meets them", () => {
    const all = { pwd: h("a"), perm: h("b"), h1b: h("c"), i140: h("d"), i485: h("e"), consular: h("f") };
    expect(bandCards(all, h("bulletin"), h("day")).map((c) => c.key)).toEqual([
      "pwd", "perm", "h1b", "i140", "bulletin", "i485", "consular", "uscis-day",
    ]);
  });

  it("leaves out a program whose figure couldn't be read, never drawing it empty", () => {
    expect(bandCards({ perm: h("b") }, null, null).map((c) => c.key)).toEqual(["perm"]);
  });

  it("gives the two cards with no step group their own link words", () => {
    const cards = bandCards({}, h("bulletin"), h("day"));
    expect(cards.map((c) => c.linkText)).toEqual(["Visa bulletin: the State Department's dates", "USCIS decisions: our daily count"]);
  });
});
