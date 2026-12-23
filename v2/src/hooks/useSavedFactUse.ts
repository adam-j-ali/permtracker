"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { SavedFactUse } from "@convex/lib/savedFactUses";

const NEITHER = { on: false, ask: false };

/**
 * Whether this account allows one new use of facts it saved, and whether its one question may still be put
 * (convex/lib/savedFactUses.ts). Neither while the answer is on its way, or while the use's switch is off.
 */
export function useSavedFactUse(use: SavedFactUse): { on: boolean; ask: boolean } {
  const mine = useQuery(api.savedFactUses.mine, {});
  return (Array.isArray(mine) ? mine.find((m) => m.use === use) : undefined) ?? NEITHER;
}
