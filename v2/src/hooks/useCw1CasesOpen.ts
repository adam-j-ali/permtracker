"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** Whether a case may be a CW-1 case yet (CW1_CASES_OPEN, convex/lib/cw1Cases.ts): false until the server says it's on. */
export function useCw1CasesOpen(): boolean {
  return useQuery(api.myRoad.cw1CasesOpen, {}) ?? false;
}
