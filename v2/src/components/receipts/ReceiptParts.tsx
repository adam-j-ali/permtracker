"use client";

/**
 * One USCIS receipt in the signed-in app, in parts the case page and the dashboard share: its status as a badge in
 * the site's one status code with the day it was read, its email alert (Watch it, Stop), its block's bar with the
 * block's full card a tap away, and the receipt month USCIS has reached for its form. Every figure is drawn by the
 * part the public pages draw it with (BlockMixBar, BlockStatusCard, ReachedMonthCard), from /api/my-receipts.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { useMutation } from "convex/react";
import { BellRingingIcon, ClockIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { AlertControl } from "@/components/numbers/AlertControl";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { AroundNumbers } from "@/components/uscis/AroundNumbers";
import { ApprovedBar } from "@/components/uscis/BlockMixBar";
import { BlockStatusCard } from "@/components/uscis/BlockStatusCard";
import { ReachedMonthCard } from "@/components/uscis/ReachedMonthCard";
import { ReceiptRoad } from "@/components/uscis/ReceiptRoad";
import { receiptRoad, type StepTimesDoc } from "@/lib/uscisSteps";
import type { ReceiptVisits } from "@/lib/db/uscisSample";
import { receiptPageHref } from "@/lib/cases/publicLinks";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import { receiptDayCount } from "@/lib/receiptDays";
import { easternDay } from "@/lib/time";
import { rememberReceipt } from "@/lib/yourReceipt";
import type { FiledWith } from "@/lib/i485FiledWith";
import { receiptMonthLine, standingOf } from "@/lib/greenCard/monthLine";
import { cn } from "@/lib/utils";
import { formName, shownStatus, type ReceiptBlockView, type ReceiptFigures, type ReceiptWatchReading, cohortOfKind } from "@/lib/myReceipts";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { numberOrderNote, SAMPLE_GROUP_TINT, SAMPLE_GROUP_WORD, QUEUED_READ_MINUTES } from "@/lib/uscisSample";
import { FoldCaret } from "@/components/data/Fold";

/** One receipt as caseReceipts.forCase and caseReceipts.mine list it: the query's own type, so the two can't drift. */
export type AppReceipt = NonNullable<FunctionReturnType<typeof api.caseReceipts.mine>>["receipts"][number];
export type ReceiptWatchState = AppReceipt["watch"]["state"];

// The reading the status pick takes is the query's watch, field for field.
const _watchFits: (w: AppReceipt["watch"]) => ReceiptWatchReading = (w) => w;
void _watchFits;

/** Where the sample's figures stand for the list: still reading, read, or the read failed. */
export type FiguresState = "loading" | "ready" | "failed";

const day = (iso: string | null) => (iso ? (formatAsOf(iso) ?? iso) : null);

/** The badge alone, for a row with little room: the word and the colour, never colour alone. */
export function ReceiptStatusBadge({ grp, className = "" }: { grp: string; className?: string }) {
  const tint = SAMPLE_GROUP_TINT[grp] ?? "flat";
  return (
    <span className={`inline-flex items-center border-2 border-foreground px-2 py-0.5 text-sm font-bold ${CASE_STATUS_FILL[tint]} ${className}`}>
      {SAMPLE_GROUP_WORD[grp] ?? grp}
    </span>
  );
}

/** The receipt's day count, large, with what it counts from; nothing until its status is read, since a decision stops it. */
export function ReceiptDays({ item, figures, state, className = "" }: { item: AppReceipt; figures: ReceiptFigures | undefined; state: FiguresState; className?: string }) {
  if (state === "loading") return null;
  const shown = shownStatus(item.watch.state === "on" ? item.watch : null, figures?.seen ?? null);
  const count = receiptDayCount(item.days, shown, easternDay());
  if (!count) return null;
  return (
    <p className={className}>
      <span className="font-heading text-4xl font-bold leading-none tabular-nums">{formatInt(count.days)}</span>{" "}
      <span className="text-base font-semibold">{count.words}</span>{" "}
      <span className="block text-sm text-muted-foreground">{count.span}</span>
    </p>
  );
}

/** The receipt's status: the badge, USCIS's own words and the days, or why there's none to show. */
export function ReceiptStatusLine({
  item,
  figures,
  state,
  sampleUnreadable,
}: {
  item: AppReceipt;
  figures: ReceiptFigures | undefined;
  state: FiguresState;
  sampleUnreadable: boolean;
}) {
  const shown = shownStatus(item.watch.state === "on" ? item.watch : null, figures?.seen ?? null);
  const lookup = receiptPageHref(item.receipt);
  if (shown) {
    return (
      <div>
        <ReceiptStatusBadge grp={shown.grp} className="text-base" />{" "}
        <p className="mt-2 font-heading text-xl font-bold leading-snug">{shown.status}</p>{" "}
        <p className="mt-1 text-sm text-muted-foreground">
          {`Checked ${day(shown.checkedDay)} by ${shown.from === "alert" ? "your email alert" : "our sample"}`}
          {shown.sinceDay ? `, showing this since ${day(shown.sinceDay)}` : ""}.{" "}
          <Link href="/uscis-case-statuses" className="link">
            What it means
          </Link>
        </p>
      </div>
    );
  }
  if (item.watch.state === "on" && item.watch.checkedAt === null && state !== "failed" && !sampleUnreadable) {
    return <p className="text-base">Your alert checks it within the hour. Its status shows here once it has.</p>;
  }
  if (state === "failed" || sampleUnreadable) {
    return <p className="text-base text-data-warn-ink">The status couldn&rsquo;t be read just now. Try again in a minute.</p>;
  }
  if (state === "loading") return <p className="text-base text-muted-foreground">Reading the status&hellip;</p>;
  return (
    <div className="flex items-start gap-2">
      <ClockIcon className="mt-1 size-4 shrink-0" weight="bold" aria-hidden="true" />{" "}
      <p className="text-base">
        Our sample hasn&rsquo;t checked this number yet.{" "}
        {lookup ? (
          <Link href={lookup} className="link font-bold">
            Look it up
          </Link>
        ) : null}{" "}
        and we&rsquo;ll add it to our checks. Its status usually shows within about {QUEUED_READ_MINUTES} minutes.
      </p>
    </div>
  );
}

/** A receipt as its email alert reads it: the case box that holds it, where the alert starts, and the alert now. */
type AlertedReceipt = Pick<AppReceipt, "receipt" | "form"> & { caseId: AppReceipt["caseId"] | null; field: AppReceipt["field"] | null; watch: Pick<AppReceipt["watch"], "state"> };

/** The receipt's email alert: "Email me changes" when off, the stop when on or waiting for its confirmation. */
export function ReceiptAlertControl({ item, canWatch, compact = false }: { item: AlertedReceipt; canWatch: boolean; compact?: boolean }) {
  const watch = useMutation(api.caseReceipts.watch);
  const stop = useMutation(api.caseReceipts.stop);
  const { caseId, field, receipt } = item;
  // An alert starts from the case that holds the receipt; one only followed can only stop.
  const from = caseId && field ? { caseId, field } : null;
  const label = `${formName(item.form)} receipt ${receipt}`;
  if (item.watch.state === "off" && !canWatch) {
    return compact ? null : <p className="text-sm text-muted-foreground">Add an email address to your account to get alerts.</p>;
  }
  return (
    <AlertControl
      state={item.watch.state}
      compact={compact}
      onWords="We email you when USCIS changes it."
      start={from && {
        words: "Email me changes",
        label: `Email me changes to the ${label}`,
        Icon: BellRingingIcon,
        cta: "app-receipt-watch",
        run: async () => {
          const r = await watch(from);
          // The funnel from a saved receipt to its alert, as the lookup's form counts its own (never the address).
          trackAlertSignup("uscis", r.state === "off" ? "refused" : "accepted", { source: "app-case" });
          return r;
        },
      }}
      stop={{ label: `Stop the email alert for the ${label}`, run: () => stop({ receipt }) }}
    />
  );
}

/** "62% of the 1,234 I-485 cases in IOE09351 are approved": the block in a sentence beside its bar. */
export function blockSentence(b: ReceiptBlockView): string {
  const approved = b.mix.groups.find((g) => g.key === "approved")?.n ?? 0;
  const which = `${b.form} cases`;
  const scope = b.every ? `the ${formatInt(b.mix.total)} ${which} in ${b.block}` : `the ${formatInt(b.mix.total)} ${which} checked so far in ${b.block}`;
  return `Of ${scope}, ${formatShareOf(approved, b.mix.total)} are approved.`;
}

/** The receipt's block: its bar and a sentence, the block's full card a tap away, and its page. */
export function ReceiptBlockSummary({ block, receipt }: { block: ReceiptBlockView; receipt: string }) {
  const href = `/uscis-receipt-blocks/${block.block}#form=${block.form}`;
  return (
    <div>
      <p className="text-sm font-bold text-muted-foreground">
        {`Your block, ${block.block}, ${day(block.asOf)}`}
      </p>{" "}
      <div className="mt-2">
        <ApprovedBar mix={block.mix} label={`The ${block.form} cases in ${block.block}`} />
      </div>{" "}
      <p className="mt-2 text-base">{keepWhole(blockSentence(block))}</p>{" "}
      <details className="group/fold group mt-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center font-semibold underline underline-offset-4 [&::-webkit-details-marker]:hidden gap-1.5">
          The block&rsquo;s full card
          {" "}
          <FoldCaret />
        </summary>
        <div className="mt-2">
          <BlockStatusCard
            block={block.block}
            asOf={block.asOf}
            mix={block.mix}
            every={block.every}
            form={block.form}
            received={block.received}
            blockCases={block.blockCases}
          />
        </div>
      </details>{" "}
      <IntentLink href={href} onClick={() => rememberReceipt(receipt)} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
        Every case in {block.block}
      </IntentLink>
    </div>
  );
}

/** Where the receipt stands among the cases USCIS received its month; nothing without a month on record. */
export function ReceiptMonthLine({ form, watch, figures, filedWith = null, className }: { form: string; watch: ReceiptWatchReading | null; figures: ReceiptFigures | undefined; /** What the case's I-485 was filed with, when it says. */ filedWith?: FiledWith | null; className?: string }) {
  if (!figures?.cohort) return null;
  const shown = shownStatus(watch, figures.seen);
  const its = figures.form && figures.form !== "USCIS" ? figures.form : form;
  return <p className={cn("text-base", className)}>{keepWhole(receiptMonthLine(cohortOfKind(figures.cohort, its === "I-485" ? filedWith : null), its, shown ? standingOf(shown) : null))}</p>;
}

/** The receipt month USCIS has reached for the receipt's form. */
export function ReceiptReached({ reached }: { reached: NonNullable<ReceiptFigures["reached"]> }) {
  return (
    <div>
      <p className="text-sm font-bold text-muted-foreground">
        {keepWhole(`Which receipt month USCIS has reached for the ${reached.form}, ${day(reached.asOf)}`)}
      </p>{" "}
      <div className="mt-2">
        <ReachedMonthCard form={reached.form} name={reached.name} reached={reached.reached} next={reached.next} blocks={reached.blocks} />
      </div>
    </div>
  );
}

/** One receipt in full: its form and number, status, alert, block and receipt month. */
export function ReceiptPanel({
  item,
  figures,
  state,
  sampleUnreadable,
  canWatch,
  road,
  steps,
  around,
  beside,
}: {
  item: AppReceipt;
  figures: ReceiptFigures | undefined;
  state: FiguresState;
  sampleUnreadable: boolean;
  canWatch: boolean;
  road?: ReceiptVisits;
  steps?: StepTimesDoc | null;
  around?: { grp: string; n: number }[];
  /** What the same case holds on each side of this step. */
  beside?: ReactNode;
}) {
  const lookup = receiptPageHref(item.receipt);
  return (
    <article className="border-2 border-border bg-card" aria-label={`${formName(figures?.form ?? item.form)} receipt ${item.receipt}`}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b-2 border-border px-4 py-3">
        <h3 className="font-heading text-lg font-bold">
          <KeepWhole>{formName(figures?.form ?? item.form)}</KeepWhole>
        </h3>{" "}
        {lookup ? (
          <IntentLink href={lookup} className="inline-flex min-h-11 items-center font-mono text-base underline underline-offset-4" data-private>
            {item.receipt}
          </IntentLink>
        ) : (
          <span className="font-mono text-base" data-private>{item.receipt}</span>
        )}
      </header>
      <div className="space-y-5 p-4">
        <ReceiptDays item={item} figures={figures} state={state} />{" "}
        <ReceiptStatusLine item={item} figures={figures} state={state} sampleUnreadable={sampleUnreadable} />{" "}
        <ReceiptMonthLine form={item.form} watch={item.watch.state === "on" ? item.watch : null} figures={figures} />{" "}
        <ReceiptAlertControl item={item} canWatch={canWatch} />{" "}
        {beside}{" "}
        {road ? (
          <ReceiptRoad road={receiptRoad(road.visits)} form={figures?.form ?? item.form} source={road.source} steps={steps ?? null} title="Its timeline" headingAs="h4" />
        ) : null}{" "}
        {around ? (
          <div>
            <h4 className="text-sm font-bold text-muted-foreground">The numbers around it</h4>{" "}
            <div className="mt-2">
              <AroundNumbers counts={around} checked={around.reduce((n, g) => n + g.n, 0)} />{" "}
              {numberOrderNote(item.receipt) ? <p className="mt-2 text-base leading-relaxed">{numberOrderNote(item.receipt)}</p> : null}
            </div>
          </div>
        ) : null}{" "}
        {figures?.block ? <ReceiptBlockSummary block={figures.block} receipt={item.receipt} /> : null}{" "}
        {figures?.reached ? <ReceiptReached reached={figures.reached} /> : null}
      </div>
    </article>
  );
}
