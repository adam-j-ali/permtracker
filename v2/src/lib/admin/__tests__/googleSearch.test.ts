import { describe, expect, it } from "vitest";

import { googleSearchOf } from "../googleSearch";

const doc = {
  week: ["2026-01-08", "2026-01-14"],
  daysRead: [7, 7],
  ours: { clicks: [1, 2], impressions: [3, 4] },
  rest: { clicks: [5, 6], impressions: [7, 8] },
  topThree: [1, 1],
  restOfPageOne: [2, 3],
  up: [{ query: "a", from: 9, to: 2, impressions: 11, clicks: 0 }],
  down: [],
  days: [["2026-01-14", 1, 2, 3, 4]],
};

describe("googleSearchOf", () => {
  it("keeps our name apart from the rest, this week and the one before", () => {
    const { week } = googleSearchOf({ search: JSON.stringify(doc) });
    expect(week?.ours).toEqual({ clicks: { now: 2, before: 1 }, shown: { now: 4, before: 3 } });
    expect(week?.rest).toEqual({ clicks: { now: 6, before: 5 }, shown: { now: 8, before: 7 } });
    expect(week?.oursByDay).toEqual([{ day: "2026-01-14", clicks: 1, shown: 2 }]);
    expect(week?.restByDay).toEqual([{ day: "2026-01-14", clicks: 3, shown: 4 }]);
  });

  it("compares nothing when a day of either week wasn't read", () => {
    const { week } = googleSearchOf({ search: JSON.stringify({ ...doc, daysRead: [6, 7] }) });
    expect(week?.ours.clicks).toEqual({ now: 2, before: null });
  });

  it("never says an AI check named us nowhere when names weren't counted, or compares checks of different sizes", () => {
    const old = { day: "2026-01-05", asked: 10, cited: 4 };
    expect(googleSearchOf({ ai: JSON.stringify(old) }).ai).toEqual({ day: "2026-01-05", asked: 10, linked: { now: 4, before: null }, named: null });
    const now = { day: "2026-01-12", asked: 10, cited: 5, named: 3 };
    expect(googleSearchOf({ ai: JSON.stringify({ ...now, weeks: [old, now] }) }).ai).toMatchObject({ linked: { now: 5, before: 4 }, named: { now: 3, before: null } });
    expect(googleSearchOf({ ai: JSON.stringify({ ...now, weeks: [{ ...old, asked: 9 }, now] }) }).ai?.linked.before).toBeNull();
  });

  it("sets a week of Google's AI answers beside the one before it, once they've been read", () => {
    expect(googleSearchOf({ search: JSON.stringify(doc) }).week?.answers).toBeNull();
    const days = Array.from({ length: 14 }, (_, i) => [`2026-01-${String(i + 1).padStart(2, "0")}`, 10, 100, i < 7 ? 1 : 2, 20]);
    const ai = { days, pages: [{ page: "https://permtracker.app/pwd-cases", clicks: 5, before: 3 }] };
    const answers = googleSearchOf({ search: JSON.stringify({ ...doc, ai }) }).week?.answers;
    expect(answers).toMatchObject({ clicks: { now: 14, before: 7 }, shown: { now: 140, before: 140 }, allClicks: 70 });
    expect(answers?.pages).toEqual([{ path: "/pwd-cases", clicks: { now: 5, before: 3 } }]);
  });

  it("is empty before anything is stored", () => {
    expect(googleSearchOf({})).toEqual({ week: null, ai: null, links: null });
  });
});
