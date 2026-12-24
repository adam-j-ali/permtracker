import { EnvelopeSimpleIcon } from "@phosphor-icons/react/ssr";

import { cn } from "@/lib/utils";

/**
 * What actually reaches an inbox, and what sets it off: one lane per alert
 * kind, a change on the federal record at the left, one email at the right,
 * and a dashed wait between them because nothing is sent while nothing
 * changes. HTML rather than SVG so the labels keep their size at any width.
 */
const ALERT_LANES = [
  "A case's status changes",
  "DOL's queue reaches your month",
  "Your bulletin cutoff moves",
  "DOL moves an employer's cases",
] as const;

export function AlertLanesFigure({ className }: { className?: string }) {
  return (
    <div
      role="img"
      aria-label="Four kinds of change on the federal record, each sending one email"
      className={cn("grid gap-4", className)}
    >
      {ALERT_LANES.map((label) => (
        <div key={label} className="flex items-center gap-3">
          <span aria-hidden="true" className="size-3.5 shrink-0 bg-data-good-ink" />{" "}
          <span className="min-w-0 text-sm font-semibold">{label}</span>{" "}
          <span aria-hidden="true" className="h-0 min-w-4 flex-1 border-t-2 border-dashed border-foreground/35" />{" "}
          <EnvelopeSimpleIcon aria-hidden="true" className="size-6 shrink-0" weight="bold" />
        </div>
      ))}
    </div>
  );
}
