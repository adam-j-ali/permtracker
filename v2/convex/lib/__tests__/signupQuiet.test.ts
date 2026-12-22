import { describe, expect, it } from "vitest";
import { quietAt, quietChange } from "../signupQuiet";

const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 11, 1);
/** `perDay` accounts a day, evenly, for 14 days up to T0. */
const steady = (perDay: number) => Array.from({ length: perDay * 14 }, (_, i) => T0 - i * ((24 * HOUR) / perDay));

describe("sign-ups gone quiet", () => {
  it("waits for eight accounts' worth of silence at the pace before it", () => {
    const eight = steady(8);
    expect(quietAt(eight, T0 + 23 * HOUR)).toBeNull();
    expect(quietAt(eight, T0 + 24 * HOUR)).toEqual({ hours: 24, perDay: 8 });
    // A quieter way in gets longer.
    expect(quietAt(steady(2), T0 + 72 * HOUR)).toBeNull();
    expect(quietAt(steady(2), T0 + 96 * HOUR)?.hours).toBe(96);
  });

  it("says nothing with too few accounts to have a pace, or none", () => {
    expect(quietAt([T0, T0 - HOUR], T0 + 900 * HOUR)).toBeNull();
    expect(quietAt([], T0)).toBeNull();
  });

  it("speaks once through a long silence, and once when it ends, however late in the hour the job runs", () => {
    const back = T0 + 200 * HOUR + 20 * 60_000;
    const all = [...steady(8), back, back + HOUR];
    const said: string[] = [];
    for (let h = 1; h <= 240; h++) {
      const now = T0 + h * HOUR + (h % 50) * 60_000;
      const change = quietChange(all.filter((t) => t <= now), now);
      if (change) said.push(`${change.kind} ${h}`);
    }
    expect(said).toEqual(["quiet 24", "back 201"]);
  });
});
