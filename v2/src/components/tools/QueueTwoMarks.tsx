import { hangInward } from "@/components/data/hangInward";
import { formatMonth } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { monthIndex } from "@convex/lib/months";

/** Months of line drawn past the outer mark on each side, so neither sits on the end. */
const PAD_MONTHS = 2;

/**
 * Two marks on one line: the month DOL is deciding now and the month filed, placed by their calendar distance, with
 * the cases in line filed before the second one said under it. It places months it's given and counts nothing.
 */
export function QueueTwoMarks({ dolMonth, month, label, ahead, className }: {
  dolMonth: string;
  month: string;
  /** What the second mark is: the reader's month, or an example said to be one. */
  label: string;
  /** Cases in line filed before `month`; null where they couldn't be counted. */
  ahead: number | null;
  className?: string;
}) {
  const lo = Math.min(monthIndex(dolMonth), monthIndex(month)) - PAD_MONTHS;
  const span = Math.max(monthIndex(dolMonth), monthIndex(month)) + PAD_MONTHS - lo;
  const at = (m: string) => ((monthIndex(m) - lo) / span) * 100;
  const dol = at(dolMonth);
  const mine = at(month);
  const count = ahead === null || mine <= dol ? null : `${formatInt(ahead)} cases in line were filed before ${formatMonth(month)}`;
  const words = [`DOL is deciding ${formatMonth(dolMonth)}`, `${label}: ${formatMonth(month)}`, count].filter(Boolean).join(". ");
  return (
    <div role="img" aria-label={`${words}.`} className={className}>
      <div aria-hidden="true">
        <div className="relative h-12 text-sm font-bold leading-tight">
          <span className={cn("absolute bottom-1 whitespace-nowrap", hangInward(dol))} style={{ left: `${dol}%` }}>
            DOL is deciding<span className="block font-heading text-base">{formatMonth(dolMonth)}</span>
          </span>
        </div>{" "}
        <div className="relative h-4 border-2 border-foreground bg-background">
          <span className="absolute inset-y-0 bg-chart-yellow" style={{ left: `${Math.min(dol, mine)}%`, width: `${Math.abs(mine - dol)}%` }} />
          <span className="absolute -inset-y-2 w-1.5 -translate-x-1/2 bg-primary ring-2 ring-primary-foreground" style={{ left: `${dol}%` }} />
          <span className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-foreground bg-background" style={{ left: `${mine}%` }} />
        </div>{" "}
        <div className="relative mt-1 h-12 text-sm font-bold leading-tight">
          <span className={cn("absolute top-1 whitespace-nowrap", hangInward(mine))} style={{ left: `${mine}%` }}>
            {label}<span className="block font-heading text-base">{formatMonth(month)}</span>
          </span>
        </div>{" "}
        {count ? <p className="mt-1 text-base">{count}.</p> : null}
      </div>
    </div>
  );
}
