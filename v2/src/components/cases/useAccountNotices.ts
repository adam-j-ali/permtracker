"use client";

import { useMemo } from "react";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { noticesByCase, type AccountNotice } from "@/lib/uscis/accountNotices";

/**
 * The notices the person's own USCIS account lists for each saved case (convex/uscisAccountReads.ts `noticesMine`), by
 * case id, for `withAccountNotices`. Empty while loading, and while the reading or its notices are switched off.
 */
export function useAccountNotices(): ReadonlyMap<string, AccountNotice[]> {
  const rows = useQuery(api.uscisAccountReads.noticesMine, {});
  return useMemo(() => noticesByCase(rows), [rows]);
}
