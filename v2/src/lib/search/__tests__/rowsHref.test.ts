import { describe, expect, it } from "vitest";

import { onlyName } from "../rowsHref";

const NAMES = ["Nigeria", "Niger", "Guinea", "Guinea-Bissau", "Papua New Guinea", "Brazil"];

describe("onlyName", () => {
  it("refuses a name that sits inside another one", () => {
    expect(onlyName("Niger", NAMES)).toBe(false);
    expect(onlyName("Guinea", NAMES)).toBe(false);
  });

  it("passes a name no other one holds", () => {
    expect(onlyName("Nigeria", NAMES)).toBe(true);
    expect(onlyName("Papua New Guinea", NAMES)).toBe(true);
    expect(onlyName("Brazil", NAMES)).toBe(true);
  });
});
