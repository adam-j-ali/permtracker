"use client";

import { useEffect, useState } from "react";

import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { stepFiguresQuery } from "@/lib/stepFiguresRequest";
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
  // The one rule for what a case asks for (stepFiguresQuery), which the Monday email reads too.
  const asked = stepFiguresQuery(office, basis);
  const code = asked.office ?? "";
  const kind = asked.basis ?? "";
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
        const { ok: _ok, ...body } = (await r.json()) as Partial<StepFiguresPayload> & { ok?: unknown };
        if (!body.steps?.i485 || !body.steps.ead) throw new Error("step estimates: no figures");
        // Every figure the route sends, whole: a field picked by hand here was one a reader never got (the card in the
        // mail and the H-1B waits went missing that way).
        if (live) setFigures({ ...body, steps: body.steps, unreadable: body.unreadable ?? [] });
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
