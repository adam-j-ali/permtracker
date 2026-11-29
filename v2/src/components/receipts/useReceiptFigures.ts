"use client";

import { useEffect, useState } from "react";

import type { MyReceiptsPayload } from "@/lib/myReceipts";

/**
 * The receipt sample's figures for the signed-in person's own receipts (/api/my-receipts), read again whenever the
 * receipts themselves change (`key`: the numbers joined). One case's when `caseId` is given, every case's otherwise.
 * `failed` is a read that didn't answer, which the parts say in words rather than showing "not checked yet".
 */
export function useReceiptFigures(caseId: string | null, key: string): { data: MyReceiptsPayload | null; failed: boolean } {
  const [data, setData] = useState<MyReceiptsPayload | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!key) {
      setData(null);
      return;
    }
    let live = true;
    setFailed(false);
    fetch(`/api/my-receipts${caseId ? `?case=${encodeURIComponent(caseId)}` : ""}`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(`my-receipts ${r.status}`);
        const body = (await r.json()) as MyReceiptsPayload;
        if (live) setData(body);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [caseId, key]);

  return { data, failed };
}
