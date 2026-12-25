import { describe, expect, it } from "vitest";

import { laterHeading } from "../LaterSections";

const ROAD = ["pwd", "recruitment", "eta9089", "i140", "greenCard"] as const;

describe("what the line of empty sections is called", () => {
  it("is what comes later while nothing after them holds a date", () => {
    expect(laterHeading(ROAD, ["eta9089", "i140", "greenCard"], new Set(["pwd", "recruitment"]))).toBe("What comes later");
    expect(laterHeading(ROAD, ["recruitment", "eta9089"], new Set())).toBe("What comes later");
  });

  it("is what hasn't been filled in once a later step holds one", () => {
    expect(laterHeading(ROAD, ["recruitment", "eta9089"], new Set(["i140"]))).toBe("Not filled in yet");
  });
});
