import { describe, expect, it } from "vitest";

import { namesIn, pastedLines } from "../nameList";
import { parseSearch } from "../query";

describe("a pasted list of employer names", () => {
  it("splits on lines and semicolons, never on a name's own comma", () => {
    expect(namesIn("Meta Platforms, Inc.\n- 3M Company\n2) 7-Eleven, Inc.\nmeta platforms, inc.")).toEqual(["Meta Platforms, Inc.", "3M Company", "7-Eleven, Inc."]);
    expect(namesIn("Meta Platforms, Inc.")).toBeNull();
    expect(namesIn("Google LLC;")).toBeNull();
  });

  it("keeps the names apart in a box that holds one line", () => {
    expect(pastedLines("Google LLC\r\nMeta Platforms, Inc.\n")).toBe("Google LLC; Meta Platforms, Inc.");
    expect(pastedLines("Google LLC")).toBeNull();
  });

  it("says which names were left out", () => {
    const { refused } = parseSearch(new URLSearchParams("employer=google-llc&left=Deloitte"));
    expect(refused).toEqual(['"Deloitte" isn\'t the name of one employer this search knows, so it was left out']);
  });
});
