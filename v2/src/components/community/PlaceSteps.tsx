"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useState } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { ScrollBox } from "@/components/ui/scroll-box";
import { TimeFrameBoxes } from "@/components/ui/time-frame";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { formatInt, formatDays } from "@/lib/format";
import { EARLIEST, heldChoices, stillWaitingShort, type HeldFrames, type PlaceFigure } from "@/lib/stepTimes";
import { timeFrameKey, type TimeFrame } from "@/lib/timeFrame";
import { countWords } from "@convex/lib/format";

/** A step's standing figure, cut to what the table draws. */
export interface PlaceRow extends PlaceFigure {
  id: string;
  label: string;
  windowDays: number | null;
}

/**
 * Every step people reported at one place, a row each: the middle wait, 9 in 10 and how many people. It opens on the
 * standing figures (the last 6 months, or 12); a picked time frame is counted from the place's listed cases. A step
 * with too few cases, or none, is named under the table, never given a figure and never left out unsaid.
 */
export function PlaceSteps({
  place,
  rows,
  today,
  caption,
  shareHref,
  frames = true,
  held,
}: {
  place: string;
  rows: PlaceRow[];
  today: string;
  caption: string;
  /** Where a reader adds their own dates; left out where the page has its own way. */
  shareHref?: string;
  /** Whether a time frame can be picked: only a place's employment-based cases are kept day by day. */
  frames?: boolean;
  /** The picks with a figure here. */
  held?: HeldFrames;
}) {
  const [time, setTime] = useState<TimeFrame | null>(null);
  const got = usePublicQuery<Record<string, PlaceFigure>>(
    time ? `/api/place-steps?${new URLSearchParams({ place, time: timeFrameKey(time) })}` : "skip",
  );
  const shown = rows.map((r) => (time ? { ...r, n: 0, median: null, p90: null, ...got.data?.[r.id] } : r));
  const timed = shown.filter((r) => r.median !== null);
  const thin = shown.filter((r) => r.median === null && r.n > 0);
  const none = shown.filter((r) => r.n === 0);
  return (
    <div className="max-w-3xl">
      {frames ? (
        <div role="group" aria-label="Pick the time frame" className="flex flex-wrap items-end gap-3">
          <TimeFrameBoxes<TimeFrame | null> value={time} onChange={setTime} today={today} earliest={EARLIEST} usual="Recent" {...heldChoices(held)} />
        </div>
      ) : null}{" "}
      <div aria-live="polite">
        {time && got.failed ? (
          <RequestFailed what="That time frame's figures" failure={got.failure} onRetry={got.retry} />
        ) : time && !got.data ? (
          <p className="mt-4 min-h-40 text-base text-muted-foreground" role="status">
            Counting.
          </p>
        ) : (
          <>
            {timed.length > 0 ? (
              <ScrollBox label={caption} className="mt-4">
                <table className="w-full border-collapse text-base">
                  <thead>
                    <tr className="border-b-2 border-border text-left">
                      <th scope="col" className="py-2 pr-2 sm:pr-3 font-bold">
                        Step{" "}
                      </th>
                      <th scope="col" className="py-2 pr-2 sm:pr-3 font-bold">
                        Middle wait{" "}
                      </th>
                      <th scope="col" className="py-2 pr-2 sm:pr-3 font-bold">
                        9 in 10 within{" "}
                      </th>
                      <th scope="col" className="py-2 font-bold">
                        People{" "}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {timed.map((r) => (
                      <tr key={r.id} className="border-b border-border align-top">
                        <th scope="row" className="py-2 pr-2 sm:pr-3 text-left font-semibold">
                          {keepWhole(r.label)}{" "}
                        </th>
                        <td className="py-2 pr-2 sm:whitespace-nowrap sm:pr-3">{formatDays(r.median!)} </td>
                        <td className="py-2 pr-2 sm:whitespace-nowrap sm:pr-3">{r.p90 == null ? "Too few" : formatDays(r.p90)} </td>
                        <td className="py-2 whitespace-nowrap">
                          {formatInt(r.n)}{" "}
                          {!time && (r.windowDays ?? 0) > 200 ? <span className="block text-sm text-muted-foreground">12 months</span> : null}{" "}
                          {r.open ? <span className="block text-sm font-semibold">{stillWaitingShort(r.open)}</span> : null}{" "}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollBox>
            ) : null}{" "}
            {thin.length > 0 ? (
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                {keepWhole(`Too few to time: ${thin.map((r) => `${r.label} (${countWords(r.n, "person", "people")})`).join("; ")}.`)}
              </p>
            ) : null}{" "}
            {none.length > 0 ? (
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                {keepWhole(`${time ? "No one listed here finished these in that time" : "No one has reported these here yet"}: ${none.map((r) => r.label).join("; ")}.`)}
              </p>
            ) : null}
          </>
        )}
      </div>{" "}
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {`People's own reports, from cases that finished a step. ${time ? "A picked time frame counts the listed ones that finished in it." : "Recent means the last 6 months, or 12 where marked."} `}
        {shareHref ? (
          <IntentLink href={shareHref} className="link inline-flex min-h-11 items-center">
            Add your dates
          </IntentLink>
        ) : null}
      </p>
    </div>
  );
}
