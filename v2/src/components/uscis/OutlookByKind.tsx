"use client";

import { useState } from "react";

import { MonthOutlook } from "@/components/uscis/MonthOutlook";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { FILED_WITH, FILED_WITH_CHOICES, FILED_WITH_WORDS, isFiledWith, type FiledWith } from "@/lib/i485FiledWith";
import { kindSoFar, outlookView, type OutlookSet } from "@/lib/monthAhead";
import { monthYear } from "@convex/lib/months";

/** The one small choice of what an I-485 was filed with: any of them until one is picked. */
export function FiledWithChoice({ value, onChange }: { value: FiledWith | null; onChange: (value: FiledWith | null) => void }) {
  return (
    <ChoiceBox roomy label="What your I-485 was filed with" value={value ?? ""} onChange={(v) => onChange(isFiledWith(v) ? v : null)}>
      <option value="">{"Any of these "}</option>
      {FILED_WITH.map((k) => (
        <option key={k} value={k}>{`${FILED_WITH_CHOICES[k]} `}</option>
      ))}
    </ChoiceBox>
  );
}

/** One kind's filing month when there's no answer ahead for it: how many are decided so far, or that too few were counted. */
export function KindSoFar({ outlooks, kind, month }: { outlooks: OutlookSet; kind: FiledWith; month: string }) {
  const soFar = kindSoFar(outlooks, kind, month);
  if (!soFar) return <p className="text-base leading-relaxed"><KeepWhole>{`We don't have a figure we trust for I-485s ${FILED_WITH_WORDS[kind]} from that month.`}</KeepWhole></p>;
  return (
    <>
      <p className="text-lg font-bold leading-relaxed"><KeepWhole>{soFar.line}</KeepWhole></p>{" "}
      {soFar.rest ? <p className="mt-1 text-base leading-relaxed">{soFar.rest}</p> : null}
    </>
  );
}

type Props = { outlooks: OutlookSet; month: string; form: string; as?: "h2" | "h3" | "h4"; className?: string; lead?: boolean };

/**
 * A filing month's months-ahead answer, and for an I-485 the small choice of what it was filed with: every kind until
 * one is picked. Nothing when the month has no answer for every kind and no kind to pick.
 */
export function OutlookByKind({ outlooks, month, form, className, ...rest }: Props) {
  const [picked, setPicked] = useState<FiledWith | null>(null);
  const chosen = picked ? (outlooks.byKind?.[picked] ?? null) : outlooks.all;
  const view = chosen && outlookView(chosen, month);
  if (!view && !outlooks.byKind) return null;
  return (
    <div className={className}>
      {outlooks.byKind ? <FiledWithChoice value={picked} onChange={setPicked} /> : null}{" "}
      <div aria-live="polite" className="mt-4">
        {view ? (
          <MonthOutlook view={view} form={form} filed={monthYear(month) ?? month} {...rest} />
        ) : picked ? (
          <KindSoFar outlooks={outlooks} kind={picked} month={month} />
        ) : null}
      </div>
    </div>
  );
}
