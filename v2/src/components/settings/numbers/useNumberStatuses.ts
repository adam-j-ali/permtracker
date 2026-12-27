"use client";

import { useEffect, useState } from "react";

import type { AccountNumberList, NumberStatusesPayload } from "@/lib/numberStatuses";

/**
 * Where the numbers on this page of the list stand in our records (/api/account-numbers), read again when the page's
 * numbers change. "failed" is a read that didn't answer, which each row says in words.
 */
export function useNumberStatuses(list: AccountNumberList | null | undefined, asked: { search: string; page: number; perPage: number }): NumberStatusesPayload | "loading" | "failed" {
  const [read, setRead] = useState<NumberStatusesPayload | "loading" | "failed">("loading");
  // A visa case number has no record of ours to read.
  const key = list?.rows.flatMap((r) => (r.kind === "visa" ? [] : [r.number])).join(" ") ?? "";
  const { search, page, perPage } = asked;

  useEffect(() => {
    if (!key) return;
    const stop = new AbortController();
    setRead("loading");
    fetch("/api/account-numbers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ search, page, perPage }),
      cache: "no-store",
      signal: stop.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(`account-numbers ${r.status}`);
        setRead((await r.json()) as NumberStatusesPayload);
      })
      .catch(() => {
        if (!stop.signal.aborted) setRead("failed");
      });
    return () => stop.abort();
  }, [key, search, page, perPage]);

  return read;
}
