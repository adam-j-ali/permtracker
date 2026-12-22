import { describe, expect, it } from "vitest";

import table from "../../../scripts/data/former_names.json";
import { nameChangesOf } from "../formerNames";

describe("an employer's former and present names", () => {
  it("links both ways", () => {
    expect(nameChangesOf("meta-platforms-inc")).toMatchObject([{ slug: "facebook-inc", is: "was", until: "2021-10-27" }]);
    expect(nameChangesOf("facebook-inc")).toMatchObject([{ slug: "meta-platforms-inc", is: "now" }]);
    expect(nameChangesOf("google-llc")).toEqual([]);
  });

  it("never pairs a page with itself, nor lists a pair twice", () => {
    const pairs = [...table.hand, ...table.printed].map((p) => `${p.now}>${p.was}`);
    expect(new Set(pairs).size).toBe(pairs.length);
    expect(pairs.filter((p) => p.split(">")[0] === p.split(">")[1])).toEqual([]);
  });
});
