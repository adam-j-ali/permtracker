"use client";

import type { ReactNode } from "react";

import { ShareViewButton } from "@/components/data/ShareViewButton";
import { ChoiceRow } from "@/components/ui/choice-row";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";

/**
 * The processing-times page's pick (the one step layout's third part): one row of quarters, and the picked quarter's
 * figures. Each quarter's figures are drawn on the server (`panels`); this only shows the one picked, the newest first.
 *
 * The pick lives in the address (`?quarter=2026-3`), so a chart's column opens its own quarter here and a shared link
 * lands on it. The page wraps this in SearchParamsBoundary.
 */
export function QuarterPickPanel({
  label,
  options,
  panels,
  initial,
}: {
  label: ReactNode;
  options: readonly { value: string; label: string }[];
  panels: Readonly<Record<string, ReactNode>>;
  initial: string;
}) {
  const asked = useUrlSearchParams().get("quarter");
  const at = asked && options.some((o) => o.value === asked) ? asked : initial;
  // Written straight to the history, which the router reads (it ignores a state of its own, so none is passed): a pick
  // is a view of this page, not a new one.
  const pick = (value: string) => {
    const url = new URL(window.location.href);
    if (value === initial) url.searchParams.delete("quarter");
    else url.searchParams.set("quarter", value);
    window.history.replaceState(null, "", url.toString());
  };
  return (
    <div>
      <ChoiceRow label={label} labelClassName="block text-sm font-semibold leading-none" options={options} value={at} onChange={pick} />{" "}
      {at !== initial ? (
        <div className="mt-3">
          <ShareViewButton />
        </div>
      ) : null}{" "}
      <div aria-live="polite" className="mt-6">
        {panels[at] ?? null}
      </div>
    </div>
  );
}
