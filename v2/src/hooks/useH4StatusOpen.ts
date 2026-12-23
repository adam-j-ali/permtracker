"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** Whether a spouse's or child's H-4 status may be followed (convex/lib/h4Status.ts). False while the answer is on its way. */
export function useH4StatusOpen(): boolean {
  return useQuery(api.myRoad.h4StatusOpen, {}) === true;
}
