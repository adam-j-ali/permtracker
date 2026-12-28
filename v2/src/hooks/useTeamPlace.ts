"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** The firm's team this person is on (convex/team.ts), or null: on none, signed out, or while it loads. */
export function useTeamPlace() {
  return useQuery(api.team.mine, {})?.place ?? null;
}

/** Whether the cases open now are the firm's: what stays with the account holder isn't offered. */
export function useWorksAsColleague(): boolean {
  return useTeamPlace()?.working === true;
}
