"use client";

import { Fragment, useState } from "react";

import { FinePrint } from "@/components/data/FinePrint";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { ChoiceRow } from "@/components/ui/choice-row";
import { IntentLink } from "@/components/ui/intent-link";
import { KeepWhole } from "@/components/ui/keep-whole";
import { I130CategoryNote } from "@/components/uscis/I130Categories";
import { formatInt, formatWholeShare } from "@/lib/format";
import { monthWaitText } from "@/lib/uscisBoard";
import type { DecidedMonth } from "@/lib/uscisSample";
import { monthYear } from "@convex/lib/months";

/** One form's answer: the month half decided, and each recent filing month's decided share (null: too few cases). */
export interface ReachedForm {
  form: string;
  /** The form as people say it ("I-485, green card"). */
  name: string;
  reached: DecidedMonth;
  next: DecidedMonth | null;
  blocks: [string, string] | null;
  wait: { from: number; to: number };
  /** Oldest first: the month, the share of its cases decided, and the cases checked. */
  months: readonly (readonly [month: string, decided: number | null, counted: number])[];
}

const said = (month: string) => monthYear(month) ?? month;

/**
 * Which filing month USCIS is approving now, one form at a time: the month large, then every recent filing month's
 * share decided as columns, the reached one lit. Every form's answer is in the page's HTML; the picker shows one.
 */
export function ReachedAnswer({ forms }: { forms: readonly ReachedForm[] }) {
  const [picked, setPicked] = useState(forms[0]?.form ?? "");
  return (
    <>
      <ChoiceRow label="Your form" options={forms.map((f) => ({ value: f.form, label: f.form }))} value={picked} onChange={setPicked} />{" "}
      {forms.map((f) => (
        <div key={f.form} hidden={f.form !== picked} className="object mt-4 p-5 sm:p-6">
          <p className="text-base font-bold text-muted-foreground">
            <KeepWhole>{`${f.name}: USCIS has decided at least half of those filed through`}</KeepWhole>
          </p>{" "}
          <p className="mt-2 font-heading text-4xl font-bold leading-none sm:text-6xl">{said(f.reached.month)}</p>{" "}
          <p className="mt-3 text-base">
            <KeepWhole>
              {f.reached.full
                ? `${formatWholeShare(f.reached.decided)} of that month's ${formatInt(f.reached.counted)} cases are decided, every one checked.`
                : `${formatWholeShare(f.reached.decided)} of the ${formatInt(f.reached.counted)} cases we checked from that month are decided.`}
            </KeepWhole>{" "}
            <KeepWhole>{`Half were done within ${monthWaitText(f.wait)}.`}</KeepWhole>
          </p>{" "}
          <ColumnChart
            className="mt-5"
            columns={f.months.map(([month, decided, counted]) => ({
              key: month,
              label: said(month),
              value: decided === null ? 0 : decided * 100,
              gap: decided === null,
              now: month === f.reached.month,
              top: month === f.reached.month ? formatWholeShare(f.reached.decided) : undefined,
              tip: decided === null ? `${said(month)}\nToo few cases to say` : `${said(month)}\n${formatWholeShare(decided)} decided\n${formatInt(counted)} cases checked`,
            }))}
            label={`${f.form}: the share of each filing month's cases decided`}
            unit="percent decided"
            format={(v) => `${Math.round(v)}%`}
            scaleMax={100}
            showMax={false}
            first={said(f.months[0]![0])}
            last={said(f.months[f.months.length - 1]![0])}
            gapKey="Too few cases"
          />{" "}
          <p className="mt-2 text-sm text-soft">
            <KeepWhole>{"Each column is one filing month. The lit one is the newest that's at least half decided."}</KeepWhole>
          </p>{" "}
          {f.next ? (
            <p className="mt-3 text-base">
              <KeepWhole>{`Next, ${said(f.next.month)}: ${formatWholeShare(f.next.decided)} decided so far.`}</KeepWhole>
            </p>
          ) : null}{" "}
          {f.blocks ? (
            <p className="mt-1 text-base">
              {(f.blocks[0] === f.blocks[1] ? [f.blocks[0]] : f.blocks).map((block, i) => (
                <Fragment key={block}>
                  {i === 0 ? (f.blocks![0] === f.blocks![1] ? "Its block: " : "Its blocks: from ") : " to "}
                  <IntentLink href={`/uscis-receipt-blocks/${block}#form=${f.form}`} className="link inline-flex min-h-11 items-center font-bold">
                    {block}
                  </IntentLink>
                </Fragment>
              ))}
            </p>
          ) : null}{" "}
          {f.form === "I-130" ? <I130CategoryNote className="mt-2" /> : null}{" "}
          <FinePrint summary="How sure this is" className="mt-2">
            <p>
              <KeepWhole>
                {`${f.reached.full ? "Every number filed that month was checked, so this is a count." : `The real share is likely between ${formatWholeShare(f.reached.low)} and ${formatWholeShare(f.reached.high)}.`} Field offices and service centers move at their own pace, so it isn't your place in a line.`}
              </KeepWhole>
            </p>
          </FinePrint>
        </div>
      ))}
    </>
  );
}
