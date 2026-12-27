import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { CASE_STATUS_FILL, caseStatusTint, prettyStatus, type CaseStatusTint, type StatusTone } from "@/lib/statusTone"

/**
 * A badge is a chip with an ink edge. A status badge is filled with its
 * meaning's colour (round 2, Oct 15 2026: the dot alone left every table
 * grey); the words always say the same thing, so colour is never the only
 * signal.
 */
const badgeVariants = cva(
  "inline-flex items-center justify-center gap-1.5 border-2 px-2 py-0.5 text-sm font-semibold w-fit whitespace-nowrap shrink-0 [&>svg]:size-3.5 [&>svg]:pointer-events-none focus-visible:ring-2 focus-visible:ring-ring overflow-hidden transition-colors",
  {
    variants: {
      variant: {
        /** Where the case or the reader is now, the one meaning lime has on a chip. */
        now: "border-foreground bg-primary text-primary-foreground [a&]:hover:bg-primary-hover",
        secondary: "border-foreground bg-muted text-foreground [a&]:hover:bg-accent",
        destructive: "border-foreground bg-destructive text-destructive-foreground [a&]:hover:bg-destructive/90",
        outline: "border-foreground bg-transparent text-foreground [a&]:hover:bg-accent",
      },
    },
    defaultVariants: {
      variant: "outline",
    },
  }
)

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

/** Each meaning's fill; black words read on all three colours in both themes. */
const TONE_FILL = {
  good: "bg-data-good text-black",
  bad: "bg-data-bad text-black",
  warn: "bg-data-warn text-black",
  flat: "bg-muted text-foreground",
} as const

/** A chip filled with what it says: good, bad, warning or neither, beside its own words. */
function ToneBadge({
  tone,
  className,
  children,
  ...props
}: {
  tone: StatusTone
  className?: string
  children: React.ReactNode
} & Omit<React.ComponentProps<"span">, "children" | "className">) {
  return (
    <Badge className={cn(TONE_FILL[tone], className)} {...props}>
      {children}
    </Badge>
  )
}

/** A soft wash of one meaning under ink words, for a row's own ending or status. */
function TintChip({ tint, className, children }: { tint: CaseStatusTint; className?: string; children: React.ReactNode }) {
  return (
    <Badge variant="outline" data-tint={tint} className={cn("border border-foreground/30 font-semibold text-foreground", CASE_STATUS_FILL[tint], className)}>
      {children}
    </Badge>
  )
}

/**
 * A DOL status in the data section's case tables: a soft wash under ink words
 * (round 3, Oct 15 2026: the full-strength fills read as alarms row after
 * row). Yellow waits in DOL's line, sage is certified or issued, purple is
 * withdrawn, red is denied, blue is out of filing order. The words carry the
 * meaning; the wash is a second signal, never the only one.
 */
function CaseStatusChip({ status, className }: { status: string; className?: string }) {
  return (
    <TintChip tint={caseStatusTint(status)} className={className}>
      <span translate="no">{prettyStatus(status)}</span>
    </TintChip>
  )
}

export { Badge, badgeVariants, CaseStatusChip, TintChip, ToneBadge }
