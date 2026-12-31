import { Fragment, type ReactNode } from "react";

import { FigurePlate } from "@/components/tools/FigurePlate";
import { ChartTips } from "@/components/data/ChartTips";
import { ApprovedEachDay } from "@/components/uscis/ApprovedEachDay";
import { BlockMixBar } from "@/components/uscis/BlockMixBar";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import { NOT_UPDATED_LABEL, receivedSpan, type BlockMix } from "@/lib/uscisSample";
import type { ApprovalDay } from "@convex/lib/blockApprovals";

/**
 * One receipt block's cases by status, as one bar: what people pass around in group chats as a picture, drawn from
 * every case the sample holds in the block, each at its newest status. The frame carries the block, the day, the
 * source and the page's address, so a screenshot of it says where it came from.
 *
 * ONE BAR, NOT A PIE. Shares of one whole read best as lengths on one line, and the small outcomes (denied, an
 * evidence request, withdrawn) stay visible as slivers beside a long approved run instead of hairline wedges.
 *
 * THE WAITING CASES BY STEP. Waiting is most of a new block, and "received" and "being processed" are what people
 * ask about, so the steps get their own rows under the bar, each a share of the block's cases like the groups above.
 */

/** "an" before a form whose first letter is said with a vowel sound (an I-765, an N-400), "a" otherwise (a G-28). */
export function articleFor(form: string): string {
  return /^[AEFHILMNORSX]/i.test(form) ? "an" : "a";
}

export function BlockStatusCard({
  block,
  asOf,
  mix,
  every,
  form,
  received,
  blockCases,
  blockNumbers = 100_000,
  estimated = true,
  days = [],
  note,
  noun = "block",
}: {
  block: string;
  asOf: string;
  mix: BlockMix;
  /** Every number in the block was checked (`blockCoverage`). */
  every: boolean;
  /** One form's cases ("I-765"), or every form's when left out. */
  form?: string;
  /** When the block's cases were received (`blockCoverage`). */
  received?: { from: string; to: string };
  /** The block's cases of every form, for the numbers that hold none. */
  blockCases?: number;
  /** How many receipt numbers the block spans (100,000 for IOE, 10,000 for a center's lockbox count: `blockSize`). */
  blockNumbers?: number;
  /** The page shows each form's estimated share below the card (the sample's estimate reaches this block). */
  estimated?: boolean;
  /** The approvals each day, oldest first, for the forms shown; none when the block's days can't be counted yet. */
  days?: readonly ApprovalDay[];
  /** A word on how to read this form's figures, inside the frame so a screenshot carries it. */
  note?: ReactNode;
  /** What the numbers are called in the caption: a block, or a range of receipt numbers that isn't one (a slice). */
  noun?: "block" | "range";
}) {
  const when = formatAsOf(asOf) ?? asOf;
  const waitingTotal = mix.waiting.reduce((s, w) => s + w.n, 0);
  // A form whose receipt USCIS's page never moves names its waiting cases for what they are (NOT_UPDATED_LABEL).
  const notUpdated = mix.groups.some((g) => g.key === "waiting" && g.label === NOT_UPDATED_LABEL);
  return (
    <FigurePlate
      title={form ? `Every ${form} case's status in ${block}` : `Every case's status in ${block}`}
      subject={every ? `Every number checked, ${when}` : `The cases checked so far, ${when}`}
      caption={
        every
          ? `Each of the ${noun}'s ${formatInt(blockNumbers)} receipt numbers was checked; ${formatInt(mix.total)} of them hold ${form ? `${articleFor(form)} ${form} case` : "a case"}${form && blockCases ? ` and ${formatInt(blockCases)} hold a case of any form` : ""}.${blockCases && blockCases < blockNumbers ? ` For nearly all of the other ${formatInt(blockNumbers - blockCases)}, USCIS's page answers "Invalid number", and it doesn't say why.` : ""} Each case is counted once, at its newest status.`
          : `The cases checked in this ${noun} so far, each counted once at its newest status. ${estimated ? `Not every number in the ${noun} has been checked yet, so the share approved for each form below is an estimate with its margin.` : `Not every number in the ${noun} has been checked yet, so these are the cases found so far.`}`
      }
      source={keepWhole(`PERM Tracker's check of USCIS receipts. permtracker.app/uscis-receipt-blocks/${block}${form ? `#form=${form}` : ""}`)}
    >
      <p className="font-heading text-5xl font-bold leading-none tabular-nums sm:text-6xl">
        {formatInt(mix.total)}
        <span className="ml-3 font-sans text-xl font-bold">cases</span>
      </p>{" "}
      {received ? <p className="mt-2 text-base text-muted-foreground">Received about {receivedSpan(received)}</p> : null}{" "}
      {note ? <div className="mt-4 border-l-4 border-chart-blue bg-card p-4 text-base">{note}</div> : null}{" "}
      <ChartTips label={`The ${formatInt(mix.total)} cases in ${block} by status`} className="mt-5">
        <BlockMixBar mix={mix} label={`The cases in ${block} by status`} list={noun === "block" ? { block, form } : undefined} />
      </ChartTips>{" "}
      <ul className="mt-5 grid grid-cols-1 gap-x-8 sm:grid-cols-2 [&>*]:min-w-0" aria-label={`The cases in ${block} by status`}>
        {mix.groups.map((g) => (
          <Fragment key={g.key}>
          <li className="flex min-h-11 items-center gap-3 border-t-2 border-border py-2 text-base">
            <span aria-hidden="true" className={`h-4 w-4 shrink-0 border-2 border-border ${g.fill}`} />{" "}
            <span className="font-bold">{keepWhole(g.label)}</span>{" "}
            <span className="ml-auto font-mono tabular-nums">{formatInt(g.n)}</span>{" "}
            <span className="w-20 text-right font-mono tabular-nums text-muted-foreground">{formatShareOf(g.n, mix.total)}</span>
          </li>{" "}
          </Fragment>
        ))}
      </ul>{" "}
      <ApprovedEachDay days={days} form={form} />{" "}
      {mix.waiting.length > 1 ? (
        <div className="mt-6">
          <p className="text-base font-bold">
            {notUpdated
              ? `What USCIS's page says for the ${formatInt(waitingTotal)} cases it hasn't updated`
              : `Where the ${formatInt(waitingTotal)} waiting cases are`}
          </p>{" "}
          {/* Each step's bar is its share of all the block's cases, the same scale as the figure beside it. On a phone
              the bar takes its own line under the step's name. */}
          <ul className="mt-2 space-y-3 sm:space-y-2">
            {mix.waiting.map((w) => (
              <Fragment key={w.label}>
              <li
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-base sm:grid-cols-[12rem_minmax(0,1fr)_10rem]"
              >
                <span>{keepWhole(w.label)}</span>{" "}
                <span aria-hidden="true" className="col-span-2 row-start-2 h-4 border-2 border-border bg-card sm:col-span-1 sm:col-start-2 sm:row-start-1">
                  <span className="block h-full bg-chart-yellow" style={{ width: `${Math.max((w.n / mix.total) * 100, 1)}%` }} />
                </span>{" "}
                <span className="whitespace-nowrap text-right font-mono tabular-nums sm:col-start-3 sm:row-start-1">
                  {formatInt(w.n)} <span className="inline-block w-12 text-muted-foreground">{formatShareOf(w.n, mix.total)}</span>
                </span>
              </li>{" "}
              </Fragment>
            ))}
          </ul>
        </div>
      ) : null}
    </FigurePlate>
  );
}
