"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** Whether a case may keep a visa refusal and its ground (convex/lib/visaRefusal.ts). False while the answer is on its way. */
export function useVisaRefusalOpen(): boolean {
  return useQuery(api.myRoad.visaRefusalOpen, {}) ?? false;
}
