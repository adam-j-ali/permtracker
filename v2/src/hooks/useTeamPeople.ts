"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";

export type TeamPeople = NonNullable<FunctionReturnType<typeof api.teamCases.people>>;

/**
 * The people a firm's cases can be given to, and whose cases the lists show now (convex/teamCases.ts): with a case, that
 * case's team. Null until a colleague has joined, and while it loads.
 */
export function useTeamPeople(caseId?: Id<"cases">): TeamPeople | null {
  return useQuery(api.teamCases.people, caseId ? { caseId } : {}) ?? null;
}

/** A person on the team as the reader is told it: themselves as "You". */
export const teamName = ({ me, people }: TeamPeople, id: Id<"users"> | null | undefined): string | null =>
  id == null ? null : id === me ? "You" : (people.find((p) => p.id === id)?.name ?? null);
