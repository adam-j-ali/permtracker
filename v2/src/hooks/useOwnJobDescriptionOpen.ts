"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** Whether a person's own case asks for the job's description yet (OWN_JOB_DESCRIPTION_OPEN, convex/lib/ownJobDescription.ts): false until the server says so. */
export function useOwnJobDescriptionOpen(): boolean {
  return useQuery(api.myRoad.ownJobDescriptionOpen, {}) ?? false;
}
