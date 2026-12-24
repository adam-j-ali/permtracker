import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PROGRAM_HISTORY_FROM, seenStatusMove } from "@/lib/statusHistory";
import { decidedSpan } from "../DecidedPath";
import { SeenDecision } from "../SeenDecision";

const words = (props: Parameters<typeof SeenDecision>[0]) => render(<SeenDecision {...props} />).container.textContent;
const at = (day: string) => Date.parse(`${day}T18:00:00Z`);

describe("a decision whose day DOL hasn't printed", () => {
  it("says on or just before the day a daily check saw it move, and how long after filing", () => {
    expect(words({ status: "CERTIFIED", seen: { day: "2026-12-10", from: "IN PROCESS" }, filedOn: "2026-12-01" })).toMatch(
      /^DOL decided it on or just before Dec(ember)? 10, 2026, when our daily check saw it move from .+, 9 days after filing\. DOL prints its own/,
    );
  });

  it("says only by that day when the check isn't daily, or first saw the case already decided", () => {
    expect(words({ status: "CERTIFIED", seen: { day: "2026-12-10", from: "IN PROCESS" }, daily: false })).toMatch(/^DOL decided it by .+when our check saw it move/);
    expect(words({ status: "DENIED", seen: { day: "2026-12-10", from: null } })).toMatch(/^DOL decided it by .+the first day our daily check saw the case/);
  });

  it("never calls a withdrawal DOL's decision, and gives no day it can't know", () => {
    expect(words({ status: "WITHDRAWN", seen: { day: "2026-12-10", from: "IN PROCESS" } })).toMatch(/^It was withdrawn on or just before/);
    expect(words({ status: "CERTIFIED", seen: null })).toBe("DOL prints its decision date in its next quarterly file.");
  });

  it("says only what our day is once the bar above gives the days", () => {
    expect(words({ status: "CERTIFIED", seen: { day: "2026-12-10", from: "IN PROCESS" }, drawn: true })).toMatch(/^Our daily check saw it move from .+ that day, so DOL decided it then or just before\. DOL prints its own/);
    expect(words({ status: "WITHDRAWN", seen: { day: "2026-12-10", from: "IN PROCESS" }, daily: false, drawn: true })).toMatch(/so it was withdrawn by then\./);
    expect(words({ status: "DENIED", seen: { day: "2026-12-10", from: null }, drawn: true })).toMatch(/^That's the first day our daily check saw the case, so DOL decided it by then\./);
  });

  it("draws the days DOL dated first, ours second, and nothing when a day is missing or out of order", () => {
    expect(decidedSpan("2026-09-16", "2026-12-20", "2026-12-24")).toEqual({ filed: "2026-09-16", ended: "2026-12-20", days: 95, own: true });
    expect(decidedSpan("2026-09-16", null, "2026-12-24")).toMatchObject({ ended: "2026-12-24", days: 99, own: false });
    expect(decidedSpan(null, "2026-12-20", null)).toBeNull();
    expect(decidedSpan("2026-12-24", "2026-12-20", null)).toBeNull();
  });

  it("doesn't date a change seen on the first day of a program's record", () => {
    const move = (day: string) => seenStatusMove([{ at: at(day), from: "IN PROCESS", to: "CERTIFIED" }], "CERTIFIED", PROGRAM_HISTORY_FROM.lca);
    expect(move(PROGRAM_HISTORY_FROM.lca)).toBeNull();
    expect(move("2026-09-10")).toEqual({ day: "2026-09-10", from: "IN PROCESS" });
  });
});
