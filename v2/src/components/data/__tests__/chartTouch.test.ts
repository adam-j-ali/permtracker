import { describe, expect, it } from "vitest";

import { nearestMark, placeTip } from "../chartTouch";

const column = (left: number, top: number) => ({ left, right: left + 9, top, bottom: 200 });
const row = (top: number, right: number) => ({ left: 20, right, top, bottom: top + 10 });

describe("nearestMark", () => {
  const columns = [column(0, 190), column(12, 20), column(24, 150)];
  it("reads the short column under a tap high above it, not its tall neighbour", () => {
    expect(nearestMark(columns, 4, 30)).toBe(0);
    expect(nearestMark(columns, 28, 30)).toBe(2);
  });
  it("reads the row a tap past its end is level with", () => {
    expect(nearestMark([row(0, 60), row(14, 300)], 250, 5)).toBe(0);
  });
  it("means nothing far from every mark", () => {
    expect(nearestMark(columns, 80, 100)).toBe(-1);
    expect(nearestMark([], 5, 5)).toBe(-1);
  });
});

describe("placeTip", () => {
  const phone = { width: 390, height: 700, top: 72 };
  const tip = { width: 200, height: 90 };
  it("stays inside both sides of a phone", () => {
    expect(placeTip({ left: 2, right: 6, top: 400, bottom: 500 }, tip, phone).left).toBe(8);
    expect(placeTip({ left: 380, right: 388, top: 400, bottom: 500 }, tip, phone).left).toBe(182);
  });
  it("sits over its mark, and never under the page's header", () => {
    expect(placeTip({ left: 180, right: 190, top: 400, bottom: 500 }, tip, phone).top).toBe(300);
    expect(placeTip({ left: 180, right: 190, top: 120, bottom: 500 }, tip, phone).top).toBe(76);
  });
  it("goes under a short mark near the top", () => {
    expect(placeTip({ left: 180, right: 190, top: 100, bottom: 120 }, tip, phone).top).toBe(130);
  });
});
