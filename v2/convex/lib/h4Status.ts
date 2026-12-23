/**
 * A spouse's or child's own H-4 status beside an H-1B: the Form I-539 that extends or changes it, and no work permit. A
 * child has none (8 CFR 274a.12(c)(26) names the spouse alone), and a spouse may not be eligible for one. Such a case is
 * an H-4 case (caseBasis "h4") marked `h4StatusOnly` when it's made (convex/myRoad.ts), and keeps its facts in the
 * I-539's own fields (./i539.ts). An H-4 case without the mark is the work permit's (./h4Road.ts).
 *
 * Closed until its Privacy Policy line is live. The switch is the Convex env var H4_STATUS_OPEN; anything but "on" is
 * off. It needs the two it stands on as well: the H-4 road (H4_ROAD) and the I-539's fields (I539_OPEN).
 *
 * @module
 */
import { i539Open } from "./i539";
import { openRoads, switchOn } from "./roadSwitches";

export const H4_STATUS_CLOSED = "H-4 status cases aren't open yet.";

export function h4StatusOpen(): boolean {
  return switchOn(process.env.H4_STATUS_OPEN) && i539Open() && openRoads().h4;
}
