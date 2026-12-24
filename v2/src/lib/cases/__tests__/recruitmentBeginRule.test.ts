import { describe, expect, it } from "vitest";

import { recruitmentBeginRule } from "../dateRules";

describe("the day recruitment has to begin by", () => {
  it("names the determination's last day, and the days left where a form asks for them", () => {
    expect(recruitmentBeginRule("2026-12-30", "2026-12-24")).toBe("Recruitment has to begin by Dec 30, 2026, when the PWD expires.");
    expect(recruitmentBeginRule("2026-12-30", "2026-12-24", { count: true })).toBe("Recruitment has to begin by Dec 30, 2026, when the PWD expires (6 days).");
    expect(recruitmentBeginRule("2026-12-25", "2026-12-24", { count: true })).toContain("(1 day).");
    expect(recruitmentBeginRule("2026-12-24", "2026-12-24", { count: true })).toContain("(today).");
  });

  it("says the determination has expired once its last day has passed, with what to do and no negative count", () => {
    const past = recruitmentBeginRule("2026-08-30", "2026-12-24", { count: true });
    expect(past).toMatch(/^The PWD expired Aug 30, 2026, and no recruitment step is entered\. If the first one began by then, enter its date\. If not, the case needs a new wage determination\.$/);
    expect(past).not.toMatch(/-\d|has to begin/);
  });
});
