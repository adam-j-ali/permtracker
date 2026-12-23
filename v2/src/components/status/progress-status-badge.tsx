import { UNDER_AUDIT } from "@convex/lib/perm/deadlines/auditAnswer"
import { formatProgressStatus } from "@convex/lib/notificationHelpers"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import type { ProgressStatus } from "@/lib/perm"

/**
 * The soft fill each progress status takes (owner, Oct 19 2026): filed green,
 * working on it yellow, RFI or RFE red, waiting for intake blue, under review
 * purple. Approved keeps the full green, so it still stands apart from filed.
 * The waiting period after recruitment is a wait too, so it's blue.
 * The words always say the same thing, so colour is never the only signal.
 */
export const PROGRESS_FILL: Record<ProgressStatus, string> = {
  working: "bg-soft-wait text-foreground",
  waiting_intake: "bg-soft-info text-foreground",
  waiting_period: "bg-soft-info text-foreground",
  filed: "bg-soft-good text-foreground",
  approved: "bg-data-good text-black",
  under_review: "bg-soft-purple text-foreground",
  rfi_rfe: "bg-soft-bad text-foreground",
}

/** The chip's words: an audit still to answer says so, and the waiting period says how many days are left until the ETA 9089 may be filed. */
export function progressChipText(status: ProgressStatus, waitingDaysLeft?: number, underAudit?: boolean): string {
  if (underAudit) return UNDER_AUDIT
  const name = formatProgressStatus(status)
  if (status !== "waiting_period" || waitingDaysLeft === undefined || waitingDaysLeft < 1) return name
  return `${name}, ${waitingDaysLeft} ${waitingDaysLeft === 1 ? "day" : "days"} left`
}

/** Where a case stands within its stage, as a soft chip. */
export function ProgressStatusBadge({
  status,
  waitingDaysLeft,
  underAudit,
  className,
}: {
  status: ProgressStatus
  /** Days left in the waiting period after recruitment (shownProgress in convex/lib/perm). */
  waitingDaysLeft?: number
  /** DOL's audit letter still waits for its answer (shownProgress). */
  underAudit?: boolean
  className?: string
}) {
  return (
    <Badge variant="outline" className={cn(PROGRESS_FILL[status], className)} data-progress={status}>
      {progressChipText(status, waitingDaysLeft, underAudit)}
    </Badge>
  )
}
