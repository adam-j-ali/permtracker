"use client";

import { useEffect, useState } from "react";

import { dataFetch } from "@/lib/net/dataFetch";
import { stepFiguresQuery } from "@/lib/stepFiguresRequest";
import type { StepPeersPayload } from "@/lib/stepPeers";

/**
 * Everyone a case's steps can be set beside (/api/step-estimates?view=peers), by the case's basis alone: the case's
 * dates, category and country stay in the page, which picks the closest group (src/lib/stepPeers.ts). Null until it's
 * read, and when it can't be: the page then shows the case's own days with no comparison.
 */
export function useStepPeers(enabled: boolean, basis: unknown): StepPeersPayload | null {
  const kind = stepFiguresQuery(null, basis).basis ?? "";
  const [peers, setPeers] = useState<StepPeersPayload | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    dataFetch(`/api/step-estimates?view=peers${kind ? `&basis=${kind}` : ""}`)
      .then(async (r) => {
        const body = r.ok ? ((await r.json()) as StepPeersPayload) : null;
        if (live && body?.steps) setPeers(body);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [enabled, kind]);
  return peers;
}
