"use client";

import { ChoiceBox } from "@/components/ui/time-frame";
import { LongWaits } from "@/components/uscis/LongWaits";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { LONG_WAIT_SPANS, longWaitsSpan } from "@/lib/longWaits";
import type { LongWaits as LongWaitsFigure } from "@/lib/uscisSample";

/** The long waits, over a year unless the reader picks another span (`?over=`). */
export function LongWaitsBySpan({ form, spans }: { form: string; spans: Partial<Record<number, LongWaitsFigure>> & { 12: LongWaitsFigure } }) {
  const asked = Number(useUrlSearchParams().get("over"));
  const months = spans[asked] ? asked : 12;
  const held = LONG_WAIT_SPANS.filter((m) => spans[m]);
  return (
    <LongWaits
      form={form}
      waits={spans[months]!}
      months={months}
      picker={
        held.length > 1 ? (
          <div className="mt-3 flex">
            <ChoiceBox label="Waiting over" value={String(months)} onChange={(v) => patchAddress({ over: v === "12" ? null : v })}>
              {held.map((m) => (
                <option key={m} value={String(m)}>{`${longWaitsSpan(m)} `}</option>
              ))}
            </ChoiceBox>
          </div>
        ) : null
      }
    />
  );
}
