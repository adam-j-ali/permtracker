import { beforeEach, describe, expect, it } from "vitest";

import { IDLE_CLOCK_KEY, IDLE_LIMIT_MS, idleTimeLeft, noteActivity, openIdleClock, startIdleClock, timeIsUp } from "../idleClock";

const NOW = 1_800_000_000_000;
const MIN = 60_000;

describe("the idle clock every tab shares", () => {
  // The clock also lives in the tab's own memory: both go back to never started, whatever ran before.
  beforeEach(() => {
    startIdleClock(0);
    localStorage.clear();
  });

  it("counts down from the last activity in any tab", () => {
    startIdleClock(NOW);
    expect(idleTimeLeft(NOW + 10 * MIN)).toBe(20 * MIN);
    // Another tab wrote.
    localStorage.setItem(IDLE_CLOCK_KEY, String(NOW + 9 * MIN));
    expect(idleTimeLeft(NOW + 10 * MIN)).toBe(29 * MIN);
  });

  it("is due at 30 minutes, and activity after that can't bring the session back", () => {
    startIdleClock(NOW);
    expect(idleTimeLeft(NOW + IDLE_LIMIT_MS)).toBe(0);
    noteActivity(NOW + IDLE_LIMIT_MS);
    expect(idleTimeLeft(NOW + IDLE_LIMIT_MS)).toBe(0);
  });

  it("starts again on activity before the time is up", () => {
    startIdleClock(NOW);
    noteActivity(NOW + 29 * MIN);
    expect(idleTimeLeft(NOW + 29 * MIN)).toBe(IDLE_LIMIT_MS);
  });

  it("never signs anyone out over a clock set back, a clock never started or a spoiled entry", () => {
    startIdleClock(NOW);
    expect(idleTimeLeft(NOW - 60 * MIN)).toBe(IDLE_LIMIT_MS);
    // Activity then puts the entry right, so the wait isn't an hour longer than it says.
    noteActivity(NOW - 60 * MIN);
    expect(idleTimeLeft(NOW - 31 * MIN)).toBe(1 * MIN);
    localStorage.setItem(IDLE_CLOCK_KEY, "soon");
    expect(idleTimeLeft(NOW - 60 * MIN)).toBe(IDLE_LIMIT_MS);
  });

  it("starts again for whoever opens the app, until the switch is on", () => {
    openIdleClock("s1", NOW, false);
    openIdleClock("s1", NOW + 5 * 60 * MIN, false);
    expect(idleTimeLeft(NOW + 5 * 60 * MIN)).toBe(IDLE_LIMIT_MS);
    expect(timeIsUp(NOW + 10 * 60 * MIN, false)).toBe(false);

    openIdleClock("s1", NOW + 10 * 60 * MIN, true);
    expect(idleTimeLeft(NOW + 10 * 60 * MIN)).toBeLessThanOrEqual(0);
    expect(timeIsUp(NOW + 10 * 60 * MIN, true)).toBe(true);
  });

  it("isn't up for a browser asked to stay signed in, or one that never opened the app", () => {
    expect(timeIsUp(NOW, true)).toBe(false);
    startIdleClock(NOW);
    localStorage.setItem("pt:keep-signed-in", JSON.stringify({ session: "s1" }));
    expect(timeIsUp(NOW + 60 * MIN, true)).toBe(false);
    // Signed in on a public page with the box ticked, the app not opened yet.
    localStorage.setItem("pt:keep-signed-in", JSON.stringify({ asked: NOW }));
    expect(timeIsUp(NOW + 60 * MIN, true)).toBe(false);
    localStorage.removeItem("pt:keep-signed-in");
    expect(timeIsUp(NOW + 60 * MIN, true)).toBe(true);
  });

  it("counts in this tab alone where storage is refused", () => {
    const refused = {
      getItem: () => { throw new Error("refused"); },
      setItem: () => { throw new Error("refused"); },
      removeItem: () => { throw new Error("refused"); },
    };
    startIdleClock(NOW, refused);
    expect(idleTimeLeft(NOW + 10 * MIN, refused)).toBe(20 * MIN);
    noteActivity(NOW + 10 * MIN, refused);
    expect(idleTimeLeft(NOW + 10 * MIN, refused)).toBe(IDLE_LIMIT_MS);
  });
});
