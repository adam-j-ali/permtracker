"use client";

import { RequestFailed } from "@/components/tools/RequestFailed";
import { ChoiceBox } from "@/components/ui/time-frame";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import type { SizeWait } from "@/lib/employerSize";
import { SIZE_BAND_MIN } from "@/lib/employerSize";
import { formatInt } from "@/lib/format";
import { monthFromIndex, monthIndex, monthYear } from "@convex/lib/months";

/** How many months back a reader can pick. */
const BACK = 24;

/**
 * The wait by employer size for another month of decisions. One month at a time: the wait falls or grows from month to
 * month, and a longer window would mix that into the sizes. Nothing is read until a pick.
 */
export function SizeWaitPick({ newest }: { newest: string }) {
  const months = Array.from({ length: BACK }, (_, i) => monthFromIndex(monthIndex(newest) - i - 1));
  const asked = useUrlSearchParams().get("size") ?? "";
  const month = months.includes(asked) ? asked : "";
  const got = usePublicQuery<{ month: string; total: number; bands: SizeWait[] }>(month ? `/api/wait-by-size?month=${month}` : "skip");
  return (
    <div className="mt-4">
      <div className="flex flex-wrap">
        <ChoiceBox label="Another month of decisions" value={month} onChange={(v) => patchAddress({ size: v || null })}>
          <option value="">{`${monthYear(newest) ?? newest}, as above `}</option>
          {months.map((m) => (
            <option key={m} value={m}>{`${monthYear(m) ?? m} `}</option>
          ))}
        </ChoiceBox>
      </div>{" "}
      {month ? (
        <div className="mt-3" aria-live="polite">
          {got.failed ? (
            <RequestFailed what="That month's figures" failure={got.failure} onRetry={got.retry} />
          ) : !got.data ? (
            <p role="status">Counting.</p>
          ) : got.data.bands.length === 0 ? (
            <p className="text-base">
              {`DOL decided ${formatInt(got.data.total)} cases with a headcount in ${monthYear(month) ?? month}, and no size had ${SIZE_BAND_MIN} of them.`}
            </p>
          ) : (
            <ul className="text-base">
              {got.data.bands.map((b) => (
                <li key={b.label} className="flex flex-wrap justify-between gap-x-4 border-b border-border py-2">
                  <span>{b.label}</span>{" "}
                  <span className="font-mono tabular-nums">{`${formatInt(b.p50)} days, ${formatInt(b.n)} cases`}</span>{" "}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
