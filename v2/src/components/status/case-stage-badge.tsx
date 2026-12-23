import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import type { CaseStatus } from "@/lib/perm"
import { STAGE_VISUALS } from "./stage-visuals"
import { keepWhole } from "@/components/ui/keep-whole";

/** Fallback for unknown/invalid stages (defensive coding) */
const FALLBACK = { fill: "bg-muted-foreground", label: "Unknown" }

interface CaseStageBadgeProps {
  stage: CaseStatus
  /** The petition's own form (petitionFormOf): the I-360 for an EB-4, the I-526 for an EB-5. */
  petitionForm?: string
  className?: string
}

/**
 * A case's stage as a quiet chip: the stage's own colour as a dot beside its
 * name. The colour is a reminder of the stage, never the whole fill.
 */
export function CaseStageBadge({ stage, petitionForm, className }: CaseStageBadgeProps) {
  const config = STAGE_VISUALS[stage] ?? FALLBACK
  return (
    <Badge className={cn("font-normal", className)} data-status={stage}>
      <span aria-hidden="true" className={cn("size-2 shrink-0", config.fill)} />
      {keepWhole(stage === "i140" && petitionForm ? petitionForm : config.label)}
    </Badge>
  )
}
