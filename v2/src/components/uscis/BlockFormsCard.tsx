import { Fragment, type ReactNode } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { keepWhole } from "@/components/ui/keep-whole";
import { BlockMixBar } from "@/components/uscis/BlockMixBar";
import { lastDays } from "@/lib/blockDays";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import { BLOCK_FORM_WORDS, formPicksHash, receivedSpan, type BlockFormChoice } from "@/lib/uscisSample";
import { APPROVAL_DAYS, approvedInDays, type ApprovalDay } from "@convex/lib/blockApprovals";

/** One form's approvals over the last days in a line, where several forms share the card. */
function WeekApproved({ days }: { days: readonly ApprovalDay[] }) {
  const week = lastDays(days);
  if (week.length < APPROVAL_DAYS) return null;
  return <p className="mt-2 text-base">{`${formatInt(approvedInDays(week, week.at(-1)![0]))} approved in the last ${APPROVAL_DAYS} days`}</p>;
}

/** "I-485 and I-765", "I-485, I-765 and I-131". */
function joinAnd(items: readonly string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * Several forms of one block on one card (Nov 27 2026), so one screenshot carries the green cards and the work permits together. Each form keeps its own
 * bar and its own count in the one frame. They're never added into one bar: an approved work permit says nothing about
 * the green card filed beside it.
 */
export function BlockFormsCard({
  block,
  asOf,
  picks,
  every,
  received,
  notes,
  daysOf,
  blockNumbers = 100_000,
  noun = "block",
}: {
  block: string;
  asOf: string;
  /** The picked forms, in the order they were picked. */
  picks: readonly BlockFormChoice[];
  /** Every number in the block was checked (`blockCoverage`). */
  every: boolean;
  received?: { from: string; to: string };
  /** A word on how to read a form's figures, by form, inside the frame so a screenshot carries it. */
  notes?: Readonly<Record<string, ReactNode>>;
  /** A form's approvals each day, oldest first; empty when the block's days can't be counted yet. */
  daysOf?: (form: string) => readonly ApprovalDay[];
  /** How many receipt numbers the block spans. */
  blockNumbers?: number;
  /** What the numbers are called in the caption: a block, or a range of receipt numbers that isn't one. */
  noun?: "block" | "range";
}) {
  const when = formatAsOf(asOf) ?? asOf;
  const forms = picks.map((c) => c.key);
  return (
    <FigurePlate
      title={`Every ${joinAnd(forms)} case's status in ${block}`}
      subject={every ? `Every number checked, ${when}` : `The cases checked so far, ${when}`}
      caption={`${every ? `Each of the ${noun}'s ${formatInt(blockNumbers)} receipt numbers was checked. ` : `The cases checked in this ${noun} so far. `}Each form has its own bar, and each case counts once, at its newest status. The forms are kept apart, because each one decides something different.`}
      source={keepWhole(`PERM Tracker's check of USCIS receipts. permtracker.app/uscis-receipt-blocks/${block}${formPicksHash(forms)}`)}
    >
      {received ? <p className="text-base text-muted-foreground">Received about {receivedSpan(received)}</p> : null}{" "}
      <ul className="m-0 list-none space-y-6 p-0" aria-label={`The ${joinAnd(forms)} cases in ${block}`}>
        {picks.map((c) => (
          <li key={c.key} className="border-t-2 border-border pt-4 first:border-t-0 first:pt-0">
            <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <span className="font-heading text-2xl font-bold">
                {keepWhole(c.key)}
                {BLOCK_FORM_WORDS[c.key] ? <span className="font-sans text-base font-bold">, {BLOCK_FORM_WORDS[c.key]}</span> : null}
              </span>{" "}
              <span className="font-mono text-xl font-bold tabular-nums">{`${formatInt(c.mix.total)} cases`}</span>
            </p>{" "}
            <ChartTips label={`The ${formatInt(c.mix.total)} ${c.key} cases in ${block} by status`} className="mt-3">
              <BlockMixBar mix={c.mix} label={`The ${c.key} cases in ${block} by status`} list={noun === "block" ? { block, form: c.key } : undefined} />
            </ChartTips>{" "}
            <ul className="mt-3 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 text-base" aria-label={`The ${c.key} cases by status`}>
              {c.mix.groups.map((g) => (
                <Fragment key={g.key}>
                  <li className="flex items-center gap-2">
                    <span aria-hidden="true" className={`inline-block size-4 shrink-0 border-2 border-border ${g.fill}`} />{" "}
                    <span>{keepWhole(g.label)}</span>{" "}
                    <span className="font-mono font-bold tabular-nums">{formatShareOf(g.n, c.mix.total)}</span>{" "}
                    <span className="font-mono tabular-nums text-muted-foreground">({formatInt(g.n)})</span>
                  </li>{" "}
                </Fragment>
              ))}
            </ul>{" "}
            <WeekApproved days={daysOf?.(c.key) ?? []} />{" "}
            {notes?.[c.key] ? <div className="mt-4 border-l-4 border-chart-blue bg-card p-4 text-base">{notes[c.key]}</div> : null}
          </li>
        ))}
      </ul>
    </FigurePlate>
  );
}
