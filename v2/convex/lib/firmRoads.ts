/**
 * The other kinds of case on the managing side: a client's asylum, TPS, DACA, naturalization, O-1, OPT, I-751, H-4
 * work permit or K-1 case, beside the green card, H-1B and H-2 kinds a firm keeps now.
 *
 * Closed until the Privacy Policy names them there. Its lines for these kinds speak of the person's own case; none
 * covers a firm keeping a client's. The switch is the Convex env var FIRM_ROADS_OPEN, set with
 * `npx convex env set FIRM_ROADS_OPEN on`; anything but "on" is off. While it's off, `create` and the import refuse
 * such a case from an account on the managing side, and the case form never offers one (myRoad.firmRoads). A kind with
 * a switch of its own (roadSwitches.ts) needs that one on too.
 *
 * Open or closed, the details stay as closed as the person's own: PERSONAL_ONLY_FIELDS and PERSONAL_ONLY_BASES keep them
 * out of the assistant, every public figure and the client's page, and such a case can't be shared with the client.
 *
 * @module
 */
import { CASE_BASES, isCaseBasis, PERSONAL_ONLY_BASES, type CaseBasis } from "./perm/greenCard";
import { isSwitchedRoad, type SwitchedRoad } from "./roadSwitches";

/** Whether an account on the managing side may keep these kinds: only "on" opens it. Read from its env var. */
export function firmRoadsOpen(): boolean {
  return process.env.FIRM_ROADS_OPEN === "on";
}

export const FIRM_ROADS_CLOSED = "This kind of case can't be added for a client yet.";

/** Why the managing side can't make a case of this kind, or null. `waiting`: the account is on the waiting side. */
export function firmRoadRefused(basis: unknown, waiting: boolean, open: boolean): string | null {
  return !waiting && !open && isCaseBasis(basis) && PERSONAL_ONLY_BASES.has(basis) ? FIRM_ROADS_CLOSED : null;
}

/** The kinds the managing side's form offers beside employment and family, in the kinds' own order. */
export function firmRoadsOffered(open: boolean, roads: Record<SwitchedRoad, boolean>): CaseBasis[] {
  if (!open) return [];
  return CASE_BASES.filter((b) => PERSONAL_ONLY_BASES.has(b) && (!isSwitchedRoad(b) || roads[b]));
}

/** What an invitation to a client is told for one of these cases: their page would be empty. */
export const FIRM_ROAD_NOT_SHARED = "This kind of case stays in your account alone, so it can't be shared with the client.";
