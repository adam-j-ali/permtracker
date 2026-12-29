"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { ownKindOf } from "@convex/lib/otherForm";
import { ALL_CLOSED, isSwitchedRoad, type SwitchedRoad } from "@convex/lib/roadSwitches";

/**
 * Which roads behind a switch are offered among the kinds of case (TPS_ROAD, DACA_ROAD: convex/lib/roadSwitches.ts):
 * each closed until the server says it's on, so nothing offers one while it loads or while it's off.
 */
export function useOpenRoads(): Readonly<Record<SwitchedRoad, boolean>> {
  return useQuery(api.myRoad.openRoads, {}) ?? ALL_CLOSED;
}

/**
 * A form or class list without what's a kind of its own while that kind is open (convex/lib/otherForm.ts ownKindOf), so
 * one case is never made as two kinds. A saved case keeps showing what it holds.
 */
export function withoutOwnKinds<T extends { value: string }>(choices: readonly T[], open: Readonly<Record<SwitchedRoad, boolean>>, held = ""): readonly T[] {
  return choices.filter(({ value }) => {
    const kind = ownKindOf(value);
    return value === held || !isSwitchedRoad(kind) || !open[kind];
  });
}

/** A list of choices without the ones whose road is closed; `roadOf` names the road a choice opens, if any. */
export function withOpenRoads<T>(choices: readonly T[], open: Readonly<Record<SwitchedRoad, boolean>>, roadOf: (choice: T) => unknown): readonly T[] {
  return choices.filter((c) => {
    const road = roadOf(c);
    return !isSwitchedRoad(road) || open[road];
  });
}
