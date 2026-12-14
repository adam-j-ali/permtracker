import { describe, expect, it } from "vitest";

import { movedWords, readFigure, sinceLastLook } from "../sinceLastLook";

describe("what a figure did since the person last looked", () => {
  it("has nothing to compare on the first look, and keeps today's reading", () => {
    const r = sinceLastLook({}, "2026-12-09", { ahead: 1200 });
    expect(r.baseline).toBeNull();
    expect(r.next).toEqual({ today: { day: "2026-12-09", values: { ahead: 1200 } } });
  });

  it("compares with the last day looked, and moves that day back when a new day starts", () => {
    const seen = { today: { day: "2026-12-07", values: { ahead: 1245 } } };
    const r = sinceLastLook(seen, "2026-12-09", { ahead: 1200 });
    expect(r.baseline).toEqual({ day: "2026-12-07", values: { ahead: 1245 } });
    expect(r.next).toEqual({ last: seen.today, today: { day: "2026-12-09", values: { ahead: 1200 } } });
  });

  it("keeps comparing with the earlier day on a second look the same day", () => {
    const seen = { last: { day: "2026-12-07", values: { ahead: 1245 } }, today: { day: "2026-12-09", values: { ahead: 1210 } } };
    const r = sinceLastLook(seen, "2026-12-09", { ahead: 1200, decided: 61 });
    expect(r.baseline).toEqual(seen.last);
    expect(r.next.today).toEqual({ day: "2026-12-09", values: { ahead: 1200, decided: 61 } });
  });

  it("ignores a stored reading that isn't one (a cleared or edited store)", () => {
    expect(sinceLastLook({ today: { day: "junk", values: { ahead: 5 } } }, "2026-12-09", { ahead: 1 }).baseline).toBeNull();
    expect(sinceLastLook({ today: { day: "2026-12-10", values: {} } }, "2026-12-09", { ahead: 1 }).baseline).toBeNull();
  });
});

describe("the move in words", () => {
  it("says fewer ahead as good, more ahead as not, and a share in points", () => {
    expect(movedWords("ahead", 1200, 1245, "2026-12-07")).toEqual({ words: "45 fewer since Dec 7", good: true, up: false });
    expect(movedWords("ahead", 1300, 1245, "2026-12-07")).toEqual({ words: "55 more since Dec 7", good: false, up: true });
    expect(movedWords("decided", 61, 59, "2026-12-07")).toEqual({ words: "Up 2 points since Dec 7", good: true, up: true });
    // A figure that didn't move gets no line at all: nothing to say, say nothing.
    expect(movedWords("decided", 59, 59, "2026-12-07")).toBeNull();
    expect(movedWords("ahead", 1245, 1245, "2026-12-07")).toBeNull();
  });
});

describe("reading a shown figure as a number", () => {
  it("takes the number, the low end of a range, and a share", () => {
    expect(readFigure("1,234")).toBe(1234);
    expect(readFigure("1,200 to 1,500")).toBe(1200);
    expect(readFigure("61%")).toBe(61);
    expect(readFigure("about")).toBeNull();
  });
});
