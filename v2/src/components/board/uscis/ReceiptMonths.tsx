"use client";

import { useMemo, useState } from "react";

import { MonthBars, type MonthBarsScheme } from "@/components/board/MonthBars";
import { MonthBlocks, type MonthBlocksMonth } from "@/components/board/uscis/MonthBlocks";
import { ChoiceRow } from "@/components/ui/choice-row";
import { keepWhole } from "@/components/ui/keep-whole";
import { NoteBanner } from "@/components/ui/note";
import { KindsBreakNote } from "@/components/uscis/KindsBreakNote";
import { MonthTable } from "@/components/uscis/MonthTable";
import type { BoardBar, BoardGrain } from "@/lib/boardMonths";
import { periodLabel, periodOf } from "@/lib/search/periods";
import { openedMonths, RECEIPT_GRAINS, receiptMonthBars, type PackedBlocks, type PackedForm, type PackedLine } from "@/lib/uscisMonthBars";
import { withIoeNumbers } from "@convex/lib/receiptWords";

/**
 * The USCIS board's receipt months (/uscis-receipt-blocks#receipt-months): one form at a time, every month the sample
 * counted in full as a bar of how its IOE numbers stand now, by month or quarter, each set against the period before
 * or a year earlier, the month USCIS has reached in lime; then a month opened in place to its receipt blocks, and the
 * month table's shares (with their margins, for a month the sample drew from). One picker sets the form for all three.
 * The bars are built here from the
 * packed months the page sends (src/lib/uscisMonthBars.ts), so the page carries a few numbers a month.
 */

export interface ReceiptMonthsProps {
  forms: readonly PackedForm[];
  blocks: PackedBlocks;
  table: { form: string; rows: readonly PackedLine[] }[];
  /** The Eastern day the page was drawn, so the server's bars and the browser's agree. */
  today: string;
}

const monthLabel = (m: string) => periodLabel(periodOf(`${m}-01`, "month"));

function schemeFor(f: PackedForm): MonthBarsScheme {
  return {
    nouns: withIoeNumbers(`${f.form}s`),
    parts: {
      filed: [
        { key: "certified", text: "Approved" },
        { key: "denied", text: "Denied or closed" },
        { key: "withdrawn", text: "Withdrawn" },
        { key: "waiting", text: "Still waiting" },
      ],
      decided: [],
    },
    units: { filed: "Cases filed", decided: "" },
    decidedWord: "decided",
    monthPages: f.monthHref !== null,
    lenses: ["filed"],
    grains: RECEIPT_GRAINS,
    agency: "USCIS",
    monthPagesNote: `Each month opens the ${f.form} page at that month, beside USCIS's own times, with a picture of it to share.`,
    gapKey: "Only sampled, not counted in full",
  };
}

export function ReceiptMonths({ forms, blocks, table, today }: ReceiptMonthsProps) {
  const [form, setForm] = useState(forms[0]?.form ?? "");
  const f = forms.find((x) => x.form === form) ?? forms[0];
  const bars = useMemo(() => {
    if (!f) return null;
    const none: Record<BoardGrain, BoardBar[]> = { month: [], quarter: [], fy: [] };
    const filed: Record<BoardGrain, BoardBar[]> = { ...none };
    for (const g of RECEIPT_GRAINS) filed[g] = receiptMonthBars(f, g, today);
    return { filed, decided: none };
  }, [f, today]);
  if (!f || !bars) return null;

  const open = new Set(openedMonths(f));
  const opened: MonthBlocksMonth[] = f.months
    .filter(([m]) => open.has(m))
    .map(([key, a, c, w, o]) => ({ key, label: monthLabel(key), total: a + c + w + o, waiting: o }));

  return (
    <div>
      <ChoiceRow label="Form" options={forms.map((x) => ({ value: x.form, label: x.form }))} value={f.form} onChange={setForm} />{" "}
      <p className="mt-3 text-base">
        {keepWhole(
          f.front
            ? `${f.name}: the newest month USCIS has decided at least half of is ${monthLabel(f.front)}${
                // The outlined bar is a month counted in full; a month the sample drew from has no bar of its own.
                f.months.some(([m, a, c, w, o]) => m === f.front && a + c + w + o > 0) ? ", outlined on the bars" : ""
              }.`
            : `${f.name}: no month has half its ${withIoeNumbers("cases")} decided yet.`,
        )}
      </p>{" "}
      {f.mix ? (
        <NoteBanner className="mt-3 max-w-3xl">
          <p>{keepWhole(f.mix)}</p>
        </NoteBanner>
      ) : null}{" "}
      <KindsBreakNote form={f.form} className="mt-3 max-w-3xl" />{" "}
      <div className="mt-6">
        <MonthBars key={f.form} bars={bars} scheme={schemeFor(f)} />
      </div>{" "}
      {opened.length ? (
        <MonthBlocks key={`blocks-${f.form}`} packed={blocks} form={f.form} months={opened} initial={f.front} monthHref={f.monthHref} />
      ) : null}{" "}
      <div className="mt-8 border-t-2 border-border pt-6">
        <h3 className="font-heading text-xl font-bold">Each month&apos;s shares</h3>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          {keepWhole(
            "The share of each month approved, denied or closed, and still waiting. A month the sample only drew from shows the range its draw allows.",
          )}
        </p>{" "}
        <div className="mt-4">
          <MonthTable key={`table-${f.form}`} series={table} form={f.form} />
        </div>
      </div>
    </div>
  );
}
