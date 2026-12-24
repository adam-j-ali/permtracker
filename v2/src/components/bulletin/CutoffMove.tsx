import { TrendChip } from "@/components/data/FigureRow";
import { moveSincePrior } from "@/lib/bulletinNext";
import type { BoardCell } from "@/lib/db/bulletin";

/**
 * How one line's cutoff moved since the bulletin before, as a coloured chip: forward is good, back is bad. Nothing for a
 * line that stayed where it was.
 */
export function CutoffMove({ cell, lastMonth, className }: { cell: Pick<BoardCell, "latest" | "latestMonth" | "states">; lastMonth: string; className?: string }) {
  const trend = moveSincePrior(cell, lastMonth);
  return trend ? <TrendChip trend={trend} className={className} /> : null;
}
