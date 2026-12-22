"use client";

import { WaitLeaders } from "@/components/entities/WaitLeaders";
import { ChoiceBox } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import type { FieldWait } from "@/lib/db/employerWait";
import { monthSpanWords, parseTimeFrame } from "@/lib/timeFrame";
import { waitChoices, waitSpan, type WaitMonths } from "@/lib/waitMonths";

/** The fastest and slowest sponsors, for the last 90 days or the months the reader picks (`?time=`). */
export function WaitLeadersByMonth({ field, months, className }: { field: FieldWait; months: WaitMonths; className?: string }) {
  const choices = waitChoices(months);
  const asked = useUrlSearchParams().get("time");
  const picked = choices.find((c) => c.value === asked);
  const span = picked ? waitSpan(months, parseTimeFrame(picked.value)) : null;
  const shown: FieldWait = span
    ? { ...field, n: span.n, p50: span.p50, fastest: span.fastest, slowest: span.slowest, employersRanked: span.employersRanked }
    : field;
  const held = Object.keys(months.days).sort();
  const period = !picked
    ? undefined
    : /^\d{4}-\d{2}$/.test(picked.value)
      ? monthSpanWords({ from: picked.value, to: picked.value })
      : picked.value === "all"
        ? monthSpanWords({ from: held[0]!, to: months.newest })
        : `in the ${picked.label.toLowerCase()}`;
  return (
    <div className={className}>
      {choices.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <ChoiceBox label="Decided in" value={picked?.value ?? "usual"} onChange={(v) => patchAddress({ time: v === "usual" ? null : v })}>
            <option value="usual">{"Last 90 days "}</option>
            {choices.map((c) => (
              <option key={c.value} value={c.value}>{`${c.label} `}</option>
            ))}
          </ChoiceBox>
        </div>
      ) : null}{" "}
      <WaitLeaders field={shown} period={period} />
    </div>
  );
}
