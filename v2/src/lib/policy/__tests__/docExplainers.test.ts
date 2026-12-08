import { describe, expect, it } from "vitest";

import { docExplainers } from "../ruleExplainers";

describe("docExplainers", () => {
  it("maps each document an article names in `explains` to that article", () => {
    expect(docExplainers().get("oig-OIG-Press-Release-120426")).toBe("/blog/dol-h1b-perm-audit");
  });
});
