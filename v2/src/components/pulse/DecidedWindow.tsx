"use client";

import { TimeFrameBoxes } from "@/components/ui/time-frame";
import { keepWhole } from "@/components/ui/keep-whole";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import type { DecidedDays } from "@/lib/decidedDaysPack";
import { formatInt } from "@/lib/format";
import { formatShareOf } from "@convex/lib/format";
import { parseTimeFrame, timeFrameDays, timeFrameKey, type TimeFrame } from "@/lib/timeFrame";
import { certifiedShareOfOutcomes } from "@convex/lib/approval";
import { longDate } from "@convex/lib/months";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

/**
 * The decided tile's three figures, and the same count over any time the reader picks. Nothing picked shows the
 * standing last 7 and 30 days, which is the page's own HTML; the address keeps a pick.
 */
export function DecidedWindow({ standing, days }: { standing: { last7: number; last30: number; certifiedPct: number | null }; days: DecidedDays | null }) {
  const params = useUrlSearchParams();
  const pick = days ? parseTimeFrame(params.get("time")) : null;
  const usual = [
    { label: "Last 7 days", value: formatInt(standing.last7) },
    { label: "Last 30 days", value: formatInt(standing.last30) },
    { label: "Certified", value: standing.certifiedPct === null ? null : `${standing.certifiedPct}%` },
  ].filter((f): f is { label: string; value: string } => f.value !== null);
  const through = days ? dayFromNumber(dayNumber(days.from) + days.total.length - 1) : "";
  return (
    <div className="mb-5">
      <div aria-live="polite">
        {pick && days ? (
          <Picked pick={pick} days={days} through={through} />
        ) : (
          <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(5.75rem,1fr))] gap-4 [&>*]:min-w-0">
            {usual.map((f) => (
              <div key={f.label}>
                <dt className="text-sm text-muted-foreground">{keepWhole(f.label)}</dt>{" "}
                <dd className="m-0 mt-1 font-heading text-2xl font-bold tabular-nums">{f.value}</dd>{" "}
              </div>
            ))}
          </dl>
        )}
      </div>{" "}
      {days ? (
        <div role="group" aria-label="Count decisions over another time" className="mt-4 flex flex-wrap items-end gap-3">
          <TimeFrameBoxes<TimeFrame | null>
            value={pick}
            onChange={(next) => patchAddress({ time: next ? timeFrameKey(next) : null })}
            today={through}
            earliest={days.from}
            usual="Last 7 and 30 days"
          />
        </div>
      ) : null}
    </div>
  );
}

function Picked({ pick, days, through }: { pick: TimeFrame; days: DecidedDays; through: string }) {
  const span = timeFrameDays(pick, through, days.from);
  const start = Math.max(0, dayNumber(span.from) - dayNumber(days.from));
  const end = Math.min(days.total.length, dayNumber(span.to) - dayNumber(days.from) + 1);
  let total = 0;
  let certified = 0;
  let unheld = 0;
  for (let i = start; i < end; i++) {
    if (days.total[i]! < 0) unheld += 1;
    else {
      total += days.total[i]!;
      certified += days.certified[i]!;
    }
  }
  const from = dayFromNumber(dayNumber(days.from) + start);
  const to = dayFromNumber(dayNumber(days.from) + Math.max(start, end - 1));
  const when = from === to ? `on ${longDate(from)}` : `from ${longDate(from)} to ${longDate(to)}`;
  const share = certifiedShareOfOutcomes(certified, total);
  const counted = end - start - unheld;
  return (
    <p className="text-lg leading-relaxed">
      {counted <= 0 ? (
        `Neither DOL's files nor our check covers any day ${when}.`
      ) : (
        <>
          <b className="font-heading text-2xl font-bold tabular-nums">{formatInt(total)}</b>{" "}
          {`PERM ${total === 1 ? "decision" : "decisions"} ${when}${share === null ? "" : `, ${formatShareOf(certified, total)} of them certified`}.`}
          {unheld > 0 ? ` ${formatInt(unheld)} of those days are in neither DOL's files nor our check, so they aren't counted.` : null}
        </>
      )}
    </p>
  );
}
