"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether Temporary Protected Status is offered among the kinds of case (TPS_ROAD, convex/lib/tps.ts): false until the
 * server says it's on, so nothing offers it while it loads or while it's off.
 */
export function useTpsRoadOpen(): boolean {
  return useQuery(api.myRoad.tpsRoadIsOpen, {}) === true;
}

/** A list of choices without TPS's while the road is closed. */
export function withTpsWhenOpen<T>(choices: readonly T[], open: boolean, isTps: (choice: T) => boolean): readonly T[] {
  return open ? choices : choices.filter((c) => !isTps(c));
}
