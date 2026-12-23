import { describe, expect, it } from "vitest";

import { compareWords } from "../TwoCountries";

const on = (iso: string) => ({ kind: "date" as const, iso });
const say = (mine: Parameters<typeof compareWords>[0]["cutoff"], theirs: Parameters<typeof compareWords>[0]["cutoff"]) =>
  compareWords({ country: "india", cutoff: mine }, { country: "worldwide", cutoff: theirs });

describe("two countries' cutoffs compared", () => {
  it("names the later cutoff whichever side it's on", () => {
    expect(say(on("2014-03-01"), on("2026-01-01"))).toBe("The final action cutoff for all other countries is about 12 years later than for India, so it reaches newer priority dates.");
    expect(say(on("2026-01-01"), on("2025-12-22"))).toBe("The final action cutoff for India is 10 days later than for all other countries, so it reaches newer priority dates.");
  });
  it("says a current line, two current ones and equal ones", () => {
    expect(say(on("2014-03-01"), { kind: "current" })).toContain("current for all other countries");
    expect(say({ kind: "current" }, { kind: "current" })).toContain("current for both");
    expect(say(on("2020-08-22"), on("2020-08-22"))).toContain("the same final action cutoff");
  });
  it("compares nothing when a line is closed, unlisted or the same country", () => {
    expect(say(on("2014-03-01"), { kind: "unavailable" })).toBeNull();
    expect(say(null, on("2026-01-01"))).toBeNull();
    expect(compareWords({ country: "india", cutoff: on("2014-03-01") }, { country: "india", cutoff: on("2014-03-01") })).toBeNull();
  });
});
