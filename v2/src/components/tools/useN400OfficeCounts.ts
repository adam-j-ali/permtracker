"use client";

import { useEffect, useState } from "react";

import { officeCountsHref } from "@/lib/caseAnswer";
import { dataFetch } from "@/lib/net/dataFetch";
import type { N400Counts } from "@/lib/n400Offices";

const TIMEOUT_MS = 15_000;

/** The picked office's N-400 counts, asked for once each and kept for the visit. Nothing is asked while `office` is null. */
export function useN400OfficeCounts(office: string | null): { counts: N400Counts | null; busy: boolean; failed: boolean } {
  const [kept, setKept] = useState<Readonly<Record<string, N400Counts | "failed">>>({});
  const held = office ? kept[office] : undefined;

  useEffect(() => {
    if (!office || held) return;
    let dropped = false;
    const keep = (value: N400Counts | "failed") => {
      if (!dropped) setKept((k) => ({ ...k, [office]: value }));
    };
    dataFetch(officeCountsHref(office), { timeoutMs: TIMEOUT_MS })
      .then(async (res) => {
        const body = res.ok ? ((await res.json()) as { n400Line?: { counts: N400Counts } }) : null;
        keep(body?.n400Line?.counts ?? "failed");
      })
      .catch(() => keep("failed"));
    return () => {
      dropped = true;
    };
  }, [office, held]);

  return { counts: held && held !== "failed" ? held : null, busy: office !== null && !held, failed: held === "failed" };
}
