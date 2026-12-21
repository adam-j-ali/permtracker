"use client";

import { useState, type ReactNode } from "react";

import { ChoiceRow } from "@/components/ui/choice-row";
import { cn } from "@/lib/utils";
import type { WageBandSeries } from "@/lib/wageLadder";

import { WageBandPanel } from "./WageBandPanel";

/**
 * The denial-by-wage drawing one fiscal year at a time: a row of the years, the newest picked first, and that year's
 * bands, with `beside` (the pooled window) next to it on a wide screen and under it on a phone. Every year stays one
 * tap away; the page no longer stacks them all.
 */
export function WageBandYearPicker({
  years,
  max,
  beside,
  className,
}: {
  years: readonly WageBandSeries[];
  max: number;
  beside?: ReactNode;
  className?: string;
}) {
  const newest = years[years.length - 1]?.fiscalYear ?? "";
  const [fy, setFy] = useState(newest);
  const picked = years.find((s) => s.fiscalYear === fy) ?? years[years.length - 1];
  if (!picked) return null;
  return (
    <div className={className}>
      <ChoiceRow
        label="Fiscal year"
        options={[...years].reverse().map((s) => ({ value: s.fiscalYear, label: `FY${s.fiscalYear}` }))}
        value={picked.fiscalYear}
        onChange={setFy}
      />{" "}
      <div className={cn("mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0", beside ? "md:grid-cols-2" : "md:max-w-xl")}>
        <WageBandPanel title={`FY${picked.fiscalYear}`} bands={picked.bands} max={max} note="Denied, of decided" />{" "}
        {beside}
      </div>
    </div>
  );
}
