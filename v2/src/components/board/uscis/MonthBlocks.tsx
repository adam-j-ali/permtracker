"use client";

import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { Fragment, useState } from "react";

import { PART_FILL } from "@/components/board/MonthBars";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatInt, formatShareOf } from "@/lib/format";
import { monthBlocks, type PackedBlocks } from "@/lib/uscisMonthBars";
import { withIoeNumbers } from "@convex/lib/receiptWords";

/**
 * A receipt month opened in place, under the USCIS board's bars: the IOE receipt blocks its cases fell in, one
 * column a block, each split by how the picked form's cases there stand, and the same blocks as links. Each block
 * opens its own page; the month opens its own page on the form's processing times, where the month can be shared.
 * The blocks are worked out on the server (src/lib/uscisBoard.ts packBlocks); this part only picks a month.
 */

export interface MonthBlocksMonth {
  /** "2026-03". */
  key: string;
  /** "Mar 2026". */
  label: string;
  /** The month's own cases of the form: received, and still waiting. */
  total: number;
  waiting: number;
}

export interface MonthBlocksProps {
  packed: PackedBlocks;
  form: string;
  /** The months a reader can open, oldest first. */
  months: readonly MonthBlocksMonth[];
  /** The month the picker opens on: the one USCIS has reached. */
  initial: string | null;
  /** The month's own page, "{month}" standing for "2026-03"; null when the form has none. */
  monthHref: string | null;
}

export function MonthBlocks({ packed, form, months, initial, monthHref }: MonthBlocksProps) {
  const [at, setAt] = useState(months.some((m) => m.key === initial) ? initial! : (months.at(-1)?.key ?? ""));
  const month = months.find((m) => m.key === at);
  if (!month) return null;
  const blocks = monthBlocks(packed, form, month.key);
  const columns: Column[] = blocks.map((b) => {
    const href = `/uscis-receipt-blocks/${b.block}#form=${form}`;
    if (!b.parts) return { key: b.block, value: 0, label: b.block, tip: `${b.block}\nOnly sampled, not counted in full`, gap: true, href };
    const p = b.parts;
    return {
      key: b.block,
      value: b.total,
      label: b.block,
      href,
      tip: [
        b.block,
        `${formatInt(b.total)} ${form}s`,
        `${formatInt(p.approved)} approved`,
        `${formatInt(p.closed)} denied or closed`,
        `${formatInt(p.withdrawn)} withdrawn`,
        `${formatInt(p.open)} still waiting`,
      ].join("\n"),
      parts: [
        { value: p.approved, fill: p.approved ? PART_FILL.certified : "", label: "Approved" },
        { value: p.closed, fill: p.closed ? PART_FILL.denied : "", label: "Denied or closed" },
        { value: p.withdrawn, fill: p.withdrawn ? PART_FILL.withdrawn : "", label: "Withdrawn" },
        // A block with none waiting draws no ink cap: alone it read as a sliver still waiting.
        { value: p.open, fill: p.open ? PART_FILL.waiting : "", label: "Still waiting" },
      ],
    };
  });

  return (
    <div className="mt-8 border-t-2 border-border pt-6">
      <h3 className="font-heading text-xl font-bold">Open a receipt month</h3>{" "}
      <ChoiceRow
        label="Pick a month"
        options={months.map((m) => ({ value: m.key, label: m.label }))}
        value={at}
        onChange={setAt}
      />{" "}
      <p className="mt-4 text-base">
        <b className="font-semibold">{month.label}</b>
        {keepWhole(
          `: ${formatInt(month.total)} ${withIoeNumbers(`${form}s`)} received, ${formatInt(month.waiting)} still waiting. Each column is one receipt block, its ${form}s by status.`,
        )}
      </p>{" "}
      {columns.length ? (
        <>
          <ColumnChart
            className="mt-4"
            label={`The receipt blocks of the ${withIoeNumbers(`${form}s`)} received in ${month.label}, each block's ${form}s by status`}
            unit={`${form}s`}
            first={blocks[0]!.block}
            last={blocks.at(-1)!.block}
            height="h-36 sm:h-44"
            columns={columns}
            gapKey="Only sampled, not counted in full"
          />{" "}
          <p className="mt-3 text-sm text-soft">
            {keepWhole(
              `A block holds 100,000 receipt numbers of every form, so its first and last days can fall in the months either side. Its ${form}s are counted whatever month they came in.`,
            )}
          </p>{" "}
          <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
            {blocks.map((b) => (
              <Fragment key={b.block}>
                {" "}
                <li>
                  <IntentLink href={`/uscis-receipt-blocks/${b.block}#form=${form}`} className="blk-row">
                    {b.block}{" "}
                    <KeepWhole className="blk-meta">
                      {b.parts ? `${formatInt(b.total)} ${form}s, ${b.total ? formatShareOf(b.parts.approved, b.total) : "0%"} approved` : "Only sampled"}
                    </KeepWhole>
                  </IntentLink>
                </li>
              </Fragment>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-4 text-base text-soft">The sample hasn&apos;t placed this month&apos;s blocks yet.</p>
      )}{" "}
      {monthHref ? (
        <p className="mt-3">
          <Link href={monthHref.replace("{month}", month.key)} className="link inline-flex min-h-11 items-center gap-1.5 font-semibold">
            {keepWhole(`The ${form}s filed in ${month.label}, beside USCIS's own times`)}
            <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4" />
          </Link>
        </p>
      ) : null}
    </div>
  );
}
