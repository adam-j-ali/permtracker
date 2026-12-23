"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** Whether a case may keep an asylee's I-730 (convex/lib/asyleeRelative.ts). False while the answer is on its way. */
export function useAsyleeRelativeOpen(): boolean {
  return useQuery(api.myRoad.asyleeRelativeOpen, {}) ?? false;
}
