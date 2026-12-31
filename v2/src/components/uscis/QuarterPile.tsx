import { SplitBar } from "@/components/data/FigureVisual";
import { type FigureTrend, TrendChip } from "@/components/data/FigureRow";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { longDate } from "@convex/lib/months";

/**
 * Whether a pile of cases is growing: what came in against what USCIS decided, on one scale, then what was left
 * waiting. Nothing without all three counts.
 */
export function QuarterPile({ id, what, months, quarterEnd, received, approved, denied, pending, trend, className }: {
  id: string;
  /** "employment-based I-485s". */
  what: string;
  /** "Jul to Sep 2026". */
  months: string;
  quarterEnd: string;
  received: number | null;
  approved: number | null;
  denied: number | null;
  pending: number | null;
  trend?: FigureTrend;
  className?: string;
}) {
  if (received === null || approved === null || denied === null || pending === null) return null;
  const decided = approved + denied;
  const most = Math.max(received, decided, 1);
  const width = (n: number) => ({ width: `${(n / most) * 100}%` });
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={className}>
      <h2 id={`${id}-h`} className={SECTION_TITLE}>
        {received > decided ? "More cases came in than USCIS decided" : "USCIS decided more cases than came in"}
      </h2>{" "}
      <p className="mt-2 text-base text-soft">
        <KeepWhole>{`All ${what}, ${months}.`}</KeepWhole>
      </p>{" "}
      <dl className="mt-4 max-w-3xl space-y-4">
        <div>
          <dt className="text-base font-semibold">Came in</dt>{" "}
          <dd className="mt-1 flex items-center gap-3">
            <span className="min-w-0 flex-1">
              <span className="block" style={width(received)}>
                <SplitBar className="h-7 max-w-none" label={`${formatInt(received)} came in`} parts={[{ value: received, tone: "info" }]} />
              </span>
            </span>{" "}
            <span className="w-20 shrink-0 text-right font-heading text-xl font-bold tabular-nums">{formatInt(received)}</span>
          </dd>
        </div>{" "}
        <div>
          <dt className="text-base font-semibold">Decided</dt>{" "}
          <dd className="mt-1 flex items-center gap-3">
            <span className="min-w-0 flex-1">
              <span className="block" style={width(decided)}>
                <SplitBar
                  className="h-7 max-w-none"
                  label={`${formatInt(approved)} approved, ${formatInt(denied)} denied`}
                  parts={[
                    { value: approved, tone: "good" },
                    { value: denied, tone: "bad" },
                  ]}
                />
              </span>
            </span>{" "}
            <span className="w-20 shrink-0 text-right font-heading text-xl font-bold tabular-nums">{formatInt(decided)}</span>
          </dd>{" "}
          <dd className="mt-1 text-base text-soft">{`${formatInt(approved)} approved, ${formatInt(denied)} denied`}</dd>
        </div>
      </dl>{" "}
      <p className="mt-4 flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-2 text-base">
        <span>
          <strong className="font-heading text-2xl font-bold tabular-nums">{formatInt(pending)}</strong> {`still waiting on ${longDate(quarterEnd) ?? quarterEnd}`}
        </span>{" "}
        {trend ? <TrendChip trend={trend} /> : null}
      </p>
    </section>
  );
}
