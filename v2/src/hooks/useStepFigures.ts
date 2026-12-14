"use client";

import { useEffect, useState } from "react";

import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { dataFetch } from "@/lib/net/dataFetch";

/**
 * The green card steps' figures (/api/step-estimates: USCIS's posted time, our count, people's reports), which take no
 * case data, so a case's dates stay in the page. Read once a component asks (`enabled`); `failed` when they couldn't be.
 * Shared by the green card tab's card and the road's line under a pending I-485.
 */
/** The figures, with the case's field office's own when `office` names one (its USCIS code: no date leaves the page). */
export function useStepFigures(
  enabled = true,
  office?: string | null,
  /** The case's basis: a family case is dated from family reports, one with no reports held (asylum, TPS...) from none. */
  basis?: unknown,
): { figures: StepFiguresPayload | null; failed: boolean } {
  const code = typeof office === "string" && /^[A-Za-z]{3}$/.test(office.trim()) ? office.trim().toUpperCase() : "";
  const kind = typeof basis === "string" && /^[a-z0-9]{2,12}$/.test(basis) ? basis : "";
  const [figures, setFigures] = useState<StepFiguresPayload | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const query = new URLSearchParams();
    if (code) query.set("office", code);
    if (kind) query.set("basis", kind);
    const q = query.toString();
    dataFetch(q ? `/api/step-estimates?${q}` : "/api/step-estimates")
      .then(async (r) => {
        if (!r.ok) throw new Error(`step estimates ${r.status}`);
        const body = (await r.json()) as Partial<StepFiguresPayload>;
        if (!body.steps?.i485 || !body.steps.ead) throw new Error("step estimates: no figures");
        if (live) setFigures({ steps: body.steps, unreadable: body.unreadable ?? [], office: body.office ?? null, tps: body.tps ?? null, daca: body.daca ?? null, n400: body.n400 ?? null, o1: body.o1 ?? null, opt: body.opt ?? null, i140: body.i140 ?? null, rfeDecision: body.rfeDecision ?? null });
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [enabled, code, kind]);

  return { figures, failed };
}
