"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether an I-485J (Supplement J) receipt may be kept on a case yet (I485J_RECEIPTS_OPEN,
 * convex/lib/i485jReceipts.ts): false until the server says it's on, so nothing offers it while it loads or while
 * it's off.
 */
export function useI485jReceiptsOpen(): boolean {
  return useQuery(api.i485jReceipts.isOpen, {}) ?? false;
}
