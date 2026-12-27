import { describe, expect, it } from "vitest";

import { activeOf, byHour, easternDayBounds, joinWeeks, mondayOf, visitFrom } from "../growth";
import { easternDaysBack, MS_PER_DAY, MS_PER_HOUR } from "../time";

const at = (iso: string) => Date.parse(iso);

describe("easternDaysBack", () => {
  it("opens on the Eastern day's first instant, across both clock changes", () => {
    // 11:30 PM on March 9 in New York is March 10 by UTC.
    expect(easternDaysBack(Date.parse("2026-03-10T03:30:00Z"), 0)).toBe(Date.parse("2026-03-09T04:00:00Z"));
    expect(easternDaysBack(Date.parse("2026-03-10T03:30:00Z"), 2)).toBe(Date.parse("2026-03-07T05:00:00Z"));
    expect(easternDaysBack(Date.parse("2026-11-02T15:00:00Z"), 2)).toBe(Date.parse("2026-10-31T04:00:00Z"));
  });
});

describe("the daily growth figures", () => {
  it("cuts days at midnight in New York, through both clock changes", () => {
    expect(easternDayBounds("2026-12-25")).toEqual({ from: at("2026-12-25T05:00:00Z"), to: at("2026-12-26T05:00:00Z") });
    const spring = easternDayBounds("2026-03-08");
    const fall = easternDayBounds("2026-11-01");
    expect((spring.to - spring.from) / MS_PER_HOUR).toBe(23);
    expect((fall.to - fall.from) / MS_PER_HOUR).toBe(25);
  });

  it("puts 11:30 PM in New York in that evening's last hour, never the next day's", () => {
    expect(byHour([at("2026-12-26T04:30:00Z")])[23]).toBe(1);
  });

  it("starts a week on Monday", () => {
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    expect(mondayOf("2026-12-28")).toBe("2026-12-28");
  });

  it("counts who came back only once that long has passed for the whole week", () => {
    const joinedAt = at("2026-12-01T15:00:00Z");
    const people = [
      { joinedAt, lastSeenAt: joinedAt + MS_PER_HOUR, role: "Immigration Attorney", hasCase: false },
      { joinedAt, lastSeenAt: joinedAt + 9 * MS_PER_DAY, role: "Waiting on my own case", hasCase: true },
    ];
    expect(joinWeeks(people, at("2026-12-25T20:00:00Z"))).toEqual([
      { week: "2026-11-30", joined: 2, practice: 1, back1: 1, back7: 1, back30: null, withCase: 1 },
    ]);
  });

  it("calls an account quiet only after 30 days of its own", () => {
    const now = at("2026-12-25T20:00:00Z");
    const old = now - 60 * MS_PER_DAY;
    expect(activeOf([{ joinedAt: old, lastSeenAt: old }, { joinedAt: old, lastSeenAt: now }, { joinedAt: now, lastSeenAt: now }], now)).toEqual({ active7: 2, active30: 2, quiet30: 1, total: 3 });
  });

  it("tells a search from a mailbox, an assistant and our own pages", () => {
    expect(["www.google.com.hk", "mail.google.com", "gemini.google.com", "permtracker.app", "accounts.google.com", "$direct", "www.bing.com", "com.reddit.frontpage", "chatgpt.com"].map(visitFrom)).toEqual(
      ["google", "other", "ai", null, null, "direct", "search", "social", "ai"],
    );
  });
});
