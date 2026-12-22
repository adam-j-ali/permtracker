"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { CaseBasis } from "@/lib/perm";

const NONE: readonly CaseBasis[] = [];

/**
 * The other kinds of case the managing side's form offers for a client (FIRM_ROADS_OPEN, convex/lib/firmRoads.ts):
 * none until the server answers, so nothing offers one while it loads or while it's off.
 */
export function useFirmRoads(): readonly CaseBasis[] {
  return useQuery(api.myRoad.firmRoads, {}) ?? NONE;
}
