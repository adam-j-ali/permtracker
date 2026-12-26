import { describe, expect, it } from "vitest";

import { placeStop, type StopInput } from "../tourPlacement";

/** Where the light and the card end up on the screen. */
function shown(i: StopInput) {
  const p = placeStop(i);
  const top = i.part.fixed ? i.part.top : i.part.top - p.scrollTo;
  return { light: [top, top + p.lit] as const, card: [p.cardTop, p.cardTop + i.card] as const };
}

describe("placeStop", () => {
  it("never lays the card over the light, or either off the screen, for any part on any screen", () => {
    for (const screen of [480, 568, 667, 780, 900, 1200])
      for (const card of [180, 220, 270])
        for (const height of [44, 120, 366, 900, 2700])
          for (const top of [90, 400, 1500, 2900]) {
            // The site's footer is taller than any phone, so the last part can always be brought up.
            const page = top + height + 500;
            const { light, card: c } = shown({ screen, header: 66, card, part: { top, height }, maxScroll: page - screen, scrollY: 0 });
            const said = JSON.stringify({ screen, card, height, top, light, c });
            expect(c[1] <= light[0] || c[0] >= light[1], said).toBe(true);
            expect(light[0], said).toBeGreaterThanOrEqual(66);
            expect(light[1], said).toBeLessThanOrEqual(screen);
            expect(c[0], said).toBeGreaterThanOrEqual(0);
            expect(c[1], said).toBeLessThanOrEqual(screen);
          }
  });

  it("puts the card above a part at the foot of a page that can't scroll further", () => {
    const { light, card } = shown({ screen: 780, header: 66, card: 220, part: { top: 2900, height: 120 }, maxScroll: 3100 - 780, scrollY: 0 });
    expect(light).toEqual([580, 700]);
    expect(card[1]).toBeLessThan(580);
  });

  it("puts the card above a part fixed to the foot of the screen, and under one in the header", () => {
    const chat = shown({ screen: 780, header: 66, card: 220, part: { top: 708, height: 56, fixed: true }, maxScroll: 900, scrollY: 300 });
    expect(chat.card[1]).toBeLessThan(708);
    const link = shown({ screen: 780, header: 66, card: 220, part: { top: 10, height: 44, fixed: true }, maxScroll: 900, scrollY: 300 });
    expect(link.card[0]).toBeGreaterThan(54);
  });
});
