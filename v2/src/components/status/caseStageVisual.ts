/**
 * A case's own tag, kept apart from stage-visuals.ts: it reads the case road's rules, and the road's rail and marks
 * on every public page need only the looks there.
 */
import { ownKindTag } from "@convex/lib/road/caseRoadView";
import { CASE_TYPE_LABELS, caseTypeOf, type CaseType } from "@convex/lib/perm/workVisa";
import { BriefcaseIcon } from "@phosphor-icons/react/ssr";

import type { CaseStatus } from "@/lib/perm";
import { OWN_KIND_COLORS, STAGE_VISUALS, WORK_VISA_COLORS, type StageVisual } from "./stage-visuals";

/**
 * The visual a case's tab or chip shows: its stage for a green card case, or its kind for a case with no such stage: an
 * H-1B or H-2 case, and a road with no I-485 (ownKindTag). A closed case keeps the closed visual, and a complete one of
 * those roads the complete visual.
 */
export function caseStageVisual(c: {
  caseStatus: CaseStatus;
  /** The petition's own form (petitionFormOf), which names the petition stage: the I-360 for an EB-4, the I-526 for an EB-5. */
  petitionForm?: string;
  caseType?: CaseType | null;
  caseBasis?: unknown;
  i485FilingDate?: string | null;
  i485ReceiptDate?: string | null;
  i485ReceiptNumber?: string | null;
}): StageVisual {
  const kind = caseTypeOf({ caseType: c.caseType ?? undefined });
  if (c.caseStatus === "closed") return STAGE_VISUALS[c.caseStatus];
  const label = kind !== "green-card" ? CASE_TYPE_LABELS[kind] : c.caseStatus === "complete" ? null : ownKindTag(c);
  if (label === null) return c.caseStatus === "i140" && c.petitionForm ? { ...STAGE_VISUALS.i140, label: c.petitionForm } : STAGE_VISUALS[c.caseStatus];
  return { label, code: label, icon: BriefcaseIcon, ...(kind !== "green-card" ? WORK_VISA_COLORS : OWN_KIND_COLORS) };
}
