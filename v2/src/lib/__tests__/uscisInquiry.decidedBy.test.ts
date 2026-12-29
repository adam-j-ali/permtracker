import { describe, expect, it } from "vitest";

import { decidedByWords } from "@/lib/uscisInquiry";

const say = (day: string) => decidedByWords("Half of cases like yours", day, "2026-11-09", "its median of 6 months");

describe("decidedByWords", () => {
  it("projects a day still to come, on the condition it rests on", () => {
    expect(say("2026-11-10")).toBe("Half of cases like yours are decided by about November 10, 2026, if USCIS keeps its median of 6 months.");
  });

  it("keeps today in the present", () => {
    expect(say("2026-11-09")).toBe("Half of cases like yours are decided by about November 9, 2026, if USCIS keeps its median of 6 months.");
  });

  it("says what happened by a day behind", () => {
    expect(say("2026-11-08")).toBe("Half of cases like yours were decided by November 8, 2026.");
  });
});
