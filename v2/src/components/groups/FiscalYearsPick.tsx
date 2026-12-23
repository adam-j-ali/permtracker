"use client";

import { ChoiceBox } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { formatApprovalRate, formatInt } from "@/lib/format";
import { approvedShareOfDecisions } from "@convex/lib/approval";

export interface FiscalYearCounts {
  fy: number;
  certified: number;
  denied: number;
  withdrawn: number;
}

/** The outcomes of the fiscal years the reader picks, added up. Nothing is added until a pick: the chart stands. */
export function FiscalYearsPick({ years }: { years: FiscalYearCounts[] }) {
  const params = useUrlSearchParams();
  const held = years.map((y) => y.fy);
  const asked = (key: string) => (held.includes(Number(params.get(key))) ? Number(params.get(key)) : null);
  const from = asked("fyfrom");
  const to = asked("fyto");
  const picked = from === null && to === null ? [] : years.filter((y) => y.fy >= (from ?? held[0]!) && y.fy <= (to ?? held.at(-1)!));
  const sum = (key: "certified" | "denied" | "withdrawn") => picked.reduce((a, y) => a + y[key], 0);
  const [certified, denied, withdrawn] = [sum("certified"), sum("denied"), sum("withdrawn")];
  const share = approvedShareOfDecisions(certified, denied);
  const span = picked.length ? (picked.length === 1 ? `fiscal year ${picked[0]!.fy}` : `fiscal years ${picked[0]!.fy} to ${picked.at(-1)!.fy}`) : "";
  const box = (key: "fyfrom" | "fyto", label: string, value: number | null) => (
    <ChoiceBox label={label} value={value === null ? "" : String(value)} onChange={(v) => patchAddress({ [key]: v || null })}>
      <option value="">{"Every year "}</option>
      {held.map((fy) => (
        <option key={fy} value={fy}>{`FY${fy} `}</option>
      ))}
    </ChoiceBox>
  );
  return (
    <div className="mt-6">
      <div role="group" aria-label="Pick the fiscal years added up" className="flex flex-wrap items-end gap-3">
        {box("fyfrom", "From fiscal year", from)}{" "}
        {box("fyto", "To fiscal year", to)}
      </div>{" "}
      {from !== null || to !== null ? (
        <p className="mt-4 border-2 border-border bg-card p-4 text-lg leading-relaxed" aria-live="polite">
          {picked.length === 0
            ? "The first year picked is after the last. Pick again."
            : `In ${span}, ${formatInt(certified)} cases were certified, ${formatInt(denied)} denied and ${formatInt(withdrawn)} withdrawn${
                share === null ? ". Too few decisions to rate." : `: ${formatApprovalRate(share)} of the certified and denied were certified.`
              }`}
        </p>
      ) : null}
    </div>
  );
}
