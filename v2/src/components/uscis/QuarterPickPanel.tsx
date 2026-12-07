"use client";

import { useState, type ReactNode } from "react";

import { ChoiceRow } from "@/components/ui/choice-row";

/**
 * The processing-times page's pick (the one step layout's third part): one row of quarters, and the picked quarter's
 * figures. Each quarter's figures are drawn on the server (`panels`); this only shows the one picked, the newest first.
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
  const [at, setAt] = useState(initial);
  return (
    <div>
      <ChoiceRow label={label} labelClassName="block text-sm font-semibold leading-none" options={options} value={at} onChange={setAt} />{" "}
      <div aria-live="polite" className="mt-6">
        {panels[at] ?? null}
      </div>
    </div>
  );
}
