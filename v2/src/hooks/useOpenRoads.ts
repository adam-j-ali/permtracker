"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { ALL_CLOSED, isSwitchedRoad, type SwitchedRoad } from "@convex/lib/roadSwitches";

/**
 * Which roads behind a switch are offered among the kinds of case (TPS_ROAD, DACA_ROAD: convex/lib/roadSwitches.ts):
 * each closed until the server says it's on, so nothing offers one while it loads or while it's off.
 */
export function useOpenRoads(): Readonly<Record<SwitchedRoad, boolean>> {
  return useQuery(api.myRoad.openRoads, {}) ?? ALL_CLOSED;
}

/** A list of choices without the ones whose road is closed; `roadOf` names the road a choice opens, if any. */
export function withOpenRoads<T>(choices: readonly T[], open: Readonly<Record<SwitchedRoad, boolean>>, roadOf: (choice: T) => unknown): readonly T[] {
  return choices.filter((c) => {
    const road = roadOf(c);
    return !isSwitchedRoad(road) || open[road];
  });
}
