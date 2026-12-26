import { describe, expect, it } from "vitest";

import { lastWholePwdDay, pwdTodayText, tallyPwdDay } from "@/lib/pwdToday";

describe("tallyPwdDay", () => {
  it("counts a day's requests out of DOL's line the way the day chart does: a wage set, withdrawn, or another end", () => {
    const t = tallyPwdDay("2026-12-01", [
      { to: "DETERMINATION ISSUED", n: 696 },
      { to: "WITHDRAWN", n: 1 },
      { to: "RETURNED UNPROCESSED", n: 2 },
      { to: "denied", n: 1 },
    ]);
    expect(t).toEqual({ day: "2026-12-01", counts: { issued: 696, withdrawn: 1, other: 3, decided: 700 } });
  });

  it("ignores a row with no count", () => {
    expect(tallyPwdDay("2026-12-01", [{ to: "WITHDRAWN", n: 0 }, { to: "DETERMINATION ISSUED", n: Number.NaN }]).counts).toEqual({
      issued: 0,
      withdrawn: 0,
      other: 0,
      decided: 0,
    });
  });
});

describe("lastWholePwdDay", () => {
  const days = [
    { date: "2026-11-27", n: 127, issued: 125, withdrawn: 2, other: 0 },
    { date: "2026-11-28", n: 3, issued: 3, withdrawn: 0, other: 0 },
    { date: "2026-11-29", n: 0, issued: 0, withdrawn: 0, other: 0 },
    { date: "2026-11-30", n: 478, issued: 473, withdrawn: 5, other: 0 },
  ];

  it("takes DOL's last working day before today from the day chart's own counts", () => {
    expect(lastWholePwdDay(days, "2026-12-01")).toEqual({ day: "2026-11-30", counts: { issued: 473, withdrawn: 5, other: 0, decided: 478 } });
  });

  it("skips the weekend back to Friday", () => {
    expect(lastWholePwdDay(days, "2026-11-30")).toEqual({ day: "2026-11-27", counts: { issued: 125, withdrawn: 2, other: 0, decided: 127 } });
  });

  it("says nothing when the chart doesn't hold that day yet, rather than an older one", () => {
    expect(lastWholePwdDay(days.slice(0, 3), "2026-12-01")).toBeNull();
  });
});

describe("pwdTodayText", () => {
  const now = Date.parse("2026-12-02T00:30:00Z"); // 7:30 PM Eastern on Tuesday, Dec 1
  const reading = {
    now,
    day: "2026-12-01",
    asOf: Date.parse("2026-12-02T00:11:00Z"),
    today: { day: "2026-12-01", counts: { issued: 696, withdrawn: 1, other: 0, decided: 697 } },
    last: { day: "2026-11-30", counts: { issued: 473, withdrawn: 5, other: 0, decided: 478 } },
  };

  it("leads with today's count and the time of the read, the last whole day beside it", () => {
    expect(pwdTodayText(reading, now)).toEqual({
      label: "Decided today",
      value: "697",
      note: "696 with a wage set. So far today, as of 7:11 PM ET.",
      last: "Monday, Nov 30: 478",
    });
  });

  it("says the last whole day when today's first read hasn't run", () => {
    expect(pwdTodayText({ ...reading, today: null }, now)).toEqual({
      label: "Decided Nov 30",
      value: "478",
      note: "473 with a wage set, Monday, Nov 30. Today's first read hasn't run yet.",
      last: null,
    });
  });

  it("leads with the last working day on a Saturday, and says why", () => {
    const saturday = Date.parse("2026-12-26T13:11:00Z");
    const quiet = { now: saturday, day: "2026-12-26", asOf: saturday, today: tallyPwdDay("2026-12-26", []), last: { day: "2026-12-23", counts: { issued: 340, withdrawn: 2, other: 0, decided: 342 } } };
    expect(pwdTodayText(quiet, saturday)).toEqual({
      label: "Decided Dec 23",
      value: "342",
      note: "340 with a wage set, Wednesday, Dec 23. DOL is closed today, Saturday.",
      last: null,
    });
  });

  it("never prints a zero for a day nothing has read", () => {
    expect(pwdTodayText({ ...reading, today: null, last: null }, now)).toEqual({
      label: "Decided today",
      value: "Not read yet",
      note: "Today's first read hasn't run yet.",
      last: null,
    });
  });
});
