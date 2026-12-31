/**
 * A compact chip for DOL's live status on a saved case: a tone dot and the
 * status word. Used on the case card for an at-a-glance read across the list.
 *
 * Never colour alone: the status word is always present, and the dot is a
 * secondary cue. The dot wears the site's one status code (`caseStatusTint`):
 * certified green, denied red, filed or waiting yellow, withdrawn purple.
 *
 * @module
 */

import { canonicalStatus } from "@/lib/caseStatusVocabulary";
import { CASE_STATUS_FILL, CASE_STATUS_MARK, caseStatusTint, type CaseStatusTint } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

/** The DOL statuses a list flags: out of filing order (an audit, an RFI), denied or withdrawn. */
const FLAGGED: ReadonlySet<CaseStatusTint> = new Set(["aside", "bad", "withdrawn"]);

/** Whether a DOL status is one a list of cases should flag, rather than say quietly. */
export function isFlaggedStatus(status: string): boolean {
  return FLAGGED.has(caseStatusTint(canonicalStatus(status)));
}

/**
 * `quiet`: in a list of cases, a status that's the case's ordinary course (waiting in line, certified) is its mark and
 * words with no box, and a flagged one (`isFlaggedStatus`) takes its tint's fill and an ink edge, so an audit or a
 * denial stands out from the rest.
 */
export function LiveStatusChip({ status, className = "", quiet = false, href }: { status: string; className?: string; quiet?: boolean; /** DOL's record for the case, opened in a new tab. Left out in a list whose card is already one link. */ href?: string | null }) {
  const label = canonicalStatus(status);
  const tint = caseStatusTint(label);
  const flagged = FLAGGED.has(tint);
  const chip = (
    <span
      data-flagged={quiet && flagged ? true : undefined}
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 px-2 py-0.5 text-xs font-medium",
        !quiet ? "border border-border" : flagged ? cn("border-2 border-foreground", CASE_STATUS_FILL[tint]) : "border-2 border-transparent px-0",
        className,
      )}
      title={`DOL's live status: ${label}`}
    >
      {/* The mark's fill (CASE_STATUS_MARK), strong enough to read as a colour at this size: the pastel wash meant
          for a whole chip's ground read as an empty white square on every case. */}
      <span
        data-testid="live-status-dot"
        data-tint={tint}
        className={`inline-block size-2.5 shrink-0 border border-foreground ${CASE_STATUS_MARK[tint]}`}
        aria-hidden="true"
      />
      <span className={quiet && flagged ? "text-foreground" : "text-muted-foreground"}>DOL:</span>{" "}
      {/* A long status ("PENDING AUDIT RESPONSE") wraps inside the chip on a narrow row instead of pushing past it. */}
      <span className={cn("min-w-0 font-semibold", href && "group-hover/status:underline")}>{label}</span>
    </span>
  );
  if (!href) return chip;
  return (
    <a href={href} target="_blank" rel="noopener" className="group/status inline-flex min-h-11 max-w-full items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      {chip}
      <span className="sr-only">, open DOL&apos;s record of this case</span>
    </a>
  );
}
