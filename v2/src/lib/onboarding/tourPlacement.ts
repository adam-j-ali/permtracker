/**
 * Where a tour stop's light and card go, so the card never lies over what it points at (it hid three quarters of two
 * stops on a small phone). The light is cut to the room the card leaves: a part taller than that is lit from its top.
 * Every length is in pixels; `top` is from the top of the page, or of the screen for a part that stays put
 * (`fixed`: the header's links, the chat button).
 */
export interface StopInput {
  screen: number;
  /** The sticky header's height. */
  header: number;
  /** The card's own height, as drawn. */
  card: number;
  part: { top: number; height: number; fixed?: boolean };
  /** How far the page can scroll. */
  maxScroll: number;
  scrollY: number;
}

export interface StopPlace {
  scrollTo: number;
  /** How much of the part is lit, from its top. */
  lit: number;
  /** The card's top on the screen. */
  cardTop: number;
}

/** Between the card and the light, and the card and the screen's edge. */
export const TOUR_GAP = 16;

export function placeStop({ screen, header, card, part, maxScroll, scrollY }: StopInput): StopPlace {
  const below = screen - card - TOUR_GAP;
  if (part.fixed) {
    const under = part.top + part.height + TOUR_GAP;
    return { scrollTo: scrollY, lit: part.height, cardTop: under <= below ? under : Math.max(TOUR_GAP, part.top - TOUR_GAP - card) };
  }
  // Under the header and over the card, a gap on each side.
  const top = header + TOUR_GAP;
  const room = Math.max(44, below - TOUR_GAP - top);
  const lit = Math.min(part.height, room);
  const clamp = (y: number) => Math.min(Math.max(0, y), Math.max(0, maxScroll));
  // A short part sits in the middle of its room, a tall one at its top.
  const scrollTo = clamp(part.top - top - (room - lit) / 2);
  const at = part.top - scrollTo;
  if (at + lit + TOUR_GAP <= below) return { scrollTo, lit, cardTop: below };
  // At the foot of a page that can't scroll further, the card goes above the light (over the header if it must).
  const over = at - TOUR_GAP - card;
  if (over >= 0) return { scrollTo, lit: Math.min(lit, screen - at), cardTop: over };
  return { scrollTo, lit: Math.max(44, below - TOUR_GAP - at), cardTop: below };
}
