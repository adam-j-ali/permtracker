"use client";

import { useEffect, useState } from "react";

import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { dataFetch } from "@/lib/net/dataFetch";

/**
 * The green card steps' figures (/api/step-estimates: USCIS's posted time, our count, people's reports), which take no
 * case data, so a case's dates stay in the page. Read once a component asks (`enabled`); `failed` when they couldn't be.
 * Shared by the green card tab's card and the road's line under a pending I-485.
 */
export function useStepFigures(enabled = true): { figures: StepFiguresPayload | null; failed: boolean } {
  const [figures, setFigures] = useState<StepFiguresPayload | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    dataFetch("/api/step-estimates")
      .then(async (r) => {
        if (!r.ok) throw new Error(`step estimates ${r.status}`);
        const body = (await r.json()) as Partial<StepFiguresPayload>;
        if (!body.steps?.i485 || !body.steps.ead) throw new Error("step estimates: no figures");
        if (live) setFigures({ steps: body.steps, unreadable: body.unreadable ?? [] });
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [enabled]);

  return { figures, failed };
}
