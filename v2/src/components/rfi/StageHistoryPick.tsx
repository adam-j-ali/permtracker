"use client";

import { packSeries, type PackedSeries } from "@/components/rfi/packedSeries";
import { PackedLine } from "@/components/rfi/RfiViews";
import { TimeFrameBoxes } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { longDate } from "@convex/lib/months";
import { formatInt } from "@/lib/format";
import { parseTimeFrame, timeFrameDays, timeFrameKey, type TimeFrame } from "@/lib/timeFrame";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

/**
 * Each status's daily count, a line where it moves, over the time frame a reader picks, one frame for all of them. It opens on every day
 * counted; the pick lives in the address.
 */
export function StageHistoryPick({ stages }: { stages: { label: string; series: PackedSeries }[] }) {
  const params = useUrlSearchParams();
  const pick = parseTimeFrame(params.get("counted"));
  const all = stages.map(({ label, series }) => {
    const start = series.from ? dayNumber(series.from) : 0;
    return { label, series, points: series.values.map((value, i) => ({ date: dayFromNumber(start + series.at[i]!), value })) };
  });
  const days = all.flatMap((s) => s.points.map((p) => p.date)).sort();
  if (days.length === 0) return null;
  const earliest = days[0]!;
  const newest = days[days.length - 1]!;
  // A count that never moved by more than one case draws a flat line; a sentence says it instead.
  const range = (s: (typeof all)[number]) => {
    const values = s.points.map((p) => p.value);
    return values.length ? { low: Math.min(...values), high: Math.max(...values) } : { low: 0, high: 0 };
  };
  const drawn = all.filter((s) => range(s).high - range(s).low > 1);
  const flat = all.filter((s) => !drawn.includes(s));
  const counted = `${longDate(earliest) ?? earliest} to ${longDate(newest) ?? newest}`;
  const frame = pick ? timeFrameDays(pick, newest, earliest) : null;
  const set = (next: TimeFrame | null) => patchAddress({ counted: next ? timeFrameKey(next) : null });
  return (
    <div className="mt-6">
      <div role="group" aria-label="Pick the days counted" className="flex flex-wrap items-end gap-3">
        <TimeFrameBoxes<TimeFrame | null> value={pick} onChange={set} today={newest} earliest={earliest} usual="Every day counted" />
      </div>{" "}
      <ul className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 [&>*]:min-w-0">
        {drawn.map(({ label, series, points }) => {
          const inside = frame ? points.filter((p) => p.date >= frame.from && p.date <= frame.to) : points;
          const last = inside[inside.length - 1];
          const first = inside[0];
          const said = !frame
            ? `${formatInt(last?.value ?? 0)} at the end of the newest day counted.`
            : !last || !first
              ? "No day in this time frame was counted."
              : inside.length === 1
                ? `${formatInt(last.value)} on ${longDate(last.date) ?? last.date}, the one day counted here.`
                : `${formatInt(first.value)} on ${longDate(first.date) ?? first.date}, ${formatInt(last.value)} on ${longDate(last.date) ?? last.date}.`;
          return (
            <li key={label} className="border-2 border-border bg-card p-4">
              {" "}
              <h3 className="font-heading text-lg font-bold">{`${label}, day by day`}</h3>{" "}
              <p className="mt-1 text-base text-soft" aria-live="polite">
                {said}
              </p>{" "}
              {inside.length > 0 ? (
                <PackedLine series={frame ? packSeries(inside) : series} label={`PERM cases at ${label} at the end of each day`} />
              ) : null}
            </li>
          );
        })}
      </ul>
      {flat.map((stage) => {
        const { low, high } = range(stage);
        return (
          <p key={stage.label} className="mt-4 text-base text-soft">
            {high === 0
              ? `No PERM case was at ${stage.label} on any day counted, ${counted}.`
              : `PERM cases at ${stage.label}: ${low === high ? formatInt(high) : `${formatInt(low)} or ${formatInt(high)}`} on every day counted, ${counted}.`}
          </p>
        );
      })}
    </div>
  );
}
