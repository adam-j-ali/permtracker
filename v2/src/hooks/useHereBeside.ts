"use client";

import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { useCaseCorpus } from "@/components/app/CaseCorpusProvider";
import { useStepPeers } from "@/hooks/useStepPeers";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";
import { hereBeside, type HereBeside } from "@/lib/stepBesideRoad";

/**
 * The step a case is at, beside the people in the same step (hereBeside). `figures`: USCIS's times and our sample's
 * months, read by the caller for the case's own office and road. `corpus`: DOL's figures where the caller already holds
 * them. Null until the figures are read, for no case, and when there's nothing to compare.
 */
export function useHereBeside(c: Record<string, unknown> | null, today: string, figures: StepFiguresPayload | null, corpus?: Pick<AppCaseCorpus, "backlog"> | null): HereBeside | null {
  const provided = useCaseCorpus();
  const peers = useStepPeers(!!c && !hasNoGreenCard(c), c?.caseBasis);
  return c ? hereBeside(c, today, { peers, corpus: corpus ?? provided, figures }) : null;
}
