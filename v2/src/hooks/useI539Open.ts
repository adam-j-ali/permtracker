"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** Whether a case may keep an I-539 (convex/lib/i539.ts i539Open). False while the answer is on its way. */
export function useI539Open(): boolean {
  return useQuery(api.myRoad.i539Open, {}) ?? false;
}
