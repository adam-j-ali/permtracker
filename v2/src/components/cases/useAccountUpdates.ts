"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { SavedReceiptUpdates, UpdateDoors } from "@/lib/uscis/accountUpdates";

const NONE: { doors: UpdateDoors; receipts: readonly SavedReceiptUpdates[]; loaded: boolean } = {
  doors: { extension: false, paste: false },
  receipts: [],
  loaded: false,
};

/**
 * The updates the person saved from their own USCIS account, by receipt (convex/uscisAccountReads.ts `updatesMine`),
 * for `updatesForCase` and `withAccountUpdates`, and which ways in are open to add more. Empty, with every door shut,
 * while it loads: nothing is offered before it's known to be open.
 */
export function useAccountUpdates(): { doors: UpdateDoors; receipts: readonly SavedReceiptUpdates[]; loaded: boolean } {
  const data = useQuery(api.uscisAccountReads.updatesMine, {});
  return data ? { doors: data.doors, receipts: data.receipts, loaded: true } : NONE;
}
