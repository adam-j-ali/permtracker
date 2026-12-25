"use client";

/**
 * "Your receipts" on the dashboard: every USCIS receipt on every saved case, each with its status as a badge, its
 * block's bar and share approved for its form, and its email alert, so someone past PERM sees where every filing
 * stands without opening each case. The row's case name opens that case's green card tab, where the receipt has its
 * block card, the receipt month and the block's follow. The parts are the case page's (ReceiptParts).
 *
 * Nothing shows while it loads or for an account with no receipt (most PERM-only accounts have none), except the box
 * that takes many numbers at once, once its switch is on (convex/receiptPaste.ts).
 */

import type { ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { LiveTag } from "@/components/data/LiveTag";
import { BoldPicture } from "@/components/ui/bold-picture";
import { CardPicture } from "@/components/ui/page-picture";
import { formPicture } from "@/lib/dayPictures";
import { KeepWhole } from "@/components/ui/keep-whole";
import { BlockMixBar } from "@/components/uscis/BlockMixBar";
import { ReceiptRoad } from "@/components/uscis/ReceiptRoad";
import type { ReceiptVisits } from "@/lib/db/uscisSample";
import { receiptRoad, type StepTimesDoc } from "@/lib/uscisSteps";
import {
  ReceiptAlertControl,
  ReceiptDays,
  ReceiptStatusBadge,
  type AppReceipt,
  type FiguresState,
} from "@/components/receipts/ReceiptParts";
import { ReceiptCadenceLine } from "@/components/uscis/ReceiptCadenceLine";
import { ReceiptPasteBox } from "@/components/receipts/ReceiptPasteBox";
import { useReceiptFigures } from "@/components/receipts/useReceiptFigures";
import { receiptPageHref } from "@/lib/cases/publicLinks";
import { formatAsOf } from "@/lib/dolFormat";
import { formatShareOf } from "@/lib/format";
import { checkStamp } from "@/lib/live";
import { formName, reachedLine, shownStatus, type ReceiptFigures } from "@/lib/myReceipts";
import { WIDGET_CONTAINER_CLASSES, WidgetHeader, WidgetLink } from "./widget-primitives";
import { PagedList } from "@/components/ui/paged-list";
import { PendingLink } from "@/components/ui/pending-link";
import { FoldCaret } from "@/components/data/Fold";

const caseHref = (r: AppReceipt) => `/cases/${r.caseId}?tab=greenCard`;

/** For a receipt the alert's checker holds and hasn't read: no time is promised, only the next check. */
const NEXT_CHECK = "We’ll read it at the next check.";

/** The lookup asks for a receipt nothing has read yet. */
function CheckNow({ receipt }: { receipt: string }) {
  const href = receiptPageHref(receipt);
  return href ? (
    <Link href={href} className="link inline-flex min-h-11 items-center text-sm font-bold">
      Check it now
    </Link>
  ) : null;
}

/** One receipt's row: the form and number, the case, the status, the block's share, the alert. */
export function MyReceiptRow({
  item,
  figures,
  state,
  sampleUnreadable,
  canWatch,
  road,
  steps,
}: {
  item: AppReceipt;
  figures: ReceiptFigures | undefined;
  state: FiguresState;
  sampleUnreadable: boolean;
  canWatch: boolean;
  /** Every status the sample saw this receipt hold (/api/my-receipts), drawn as its road when there are two or more. */
  road?: ReceiptVisits;
  steps?: StepTimesDoc | null;
}): ReactNode {
  const shown = shownStatus(item.watch.state === "on" ? item.watch : null, figures?.seen ?? null);
  const block = figures?.block ?? null;
  const approved = block?.mix.groups.find((g) => g.key === "approved")?.n ?? 0;
  const statusWords = shown
    ? `${shown.status}, checked ${formatAsOf(shown.checkedDay) ?? shown.checkedDay}`
    : state === "failed" || sampleUnreadable
      ? "Status couldn’t be read just now"
      : state === "loading"
        ? "Reading the status…"
        : item.watch.state === "on"
          ? NEXT_CHECK
          : "We haven’t checked this one yet";
  const unread = !shown && state === "ready" && !sampleUnreadable;
  return (
    <li className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_auto] sm:items-center [&>*]:min-w-0">
      <div className="sm:flex sm:items-start sm:gap-4">
        <CardPicture name={formPicture(figures?.form ?? item.form)} className="w-16 sm:mx-0 sm:w-20 sm:shrink-0" />{" "}
        <div className="min-w-0" data-beside="">
        <p className="font-semibold">
          <KeepWhole>{formName(figures?.form ?? item.form)}</KeepWhole>{" "}
          <span className="font-mono font-normal" data-private>{item.receipt}</span>
        </p>{" "}
        <p className="text-sm text-muted-foreground">
          <Link href={caseHref(item)} className="link inline-flex min-h-11 items-center" data-private>
            {item.caseLabel}
          </Link>
        </p>{" "}
        <ReceiptDays item={item} figures={figures} state={state} className="mb-2" />{" "}
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {shown ? <ReceiptStatusBadge grp={shown.grp} /> : null}{" "}
          <span className={state === "failed" || sampleUnreadable ? "text-data-warn-ink" : ""}>{statusWords}</span>{" "}
          {shown ? <LiveTag at={checkStamp(shown.checkedDay)} /> : null}{" "}
          {unread ? <CheckNow receipt={item.receipt} /> : null}
        </p>
        </div>
      </div>{" "}
      {block || figures?.reached ? (
        <div>
          {block ? (
            <>
              <BlockMixBar mix={block.mix} size="sm" label={`The ${block.form ? `${block.form} ` : ""}cases in ${block.block} by status`} />{" "}
              <p className="mt-1 text-sm text-muted-foreground">
                <Link href={`/uscis-receipt-blocks/${block.block}${block.form ? `#form=${block.form}` : ""}`} className="link">
                  {`${block.block}: ${formatShareOf(approved, block.mix.total)} approved`}
                </Link>
              </p>
            </>
          ) : null}{" "}
          {figures?.reached ? (
            // How far USCIS has got for this form: the month most receipts are decided through, against this one.
            <p className="mt-1 text-sm text-muted-foreground">
              {reachedLine(figures.reached)}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="hidden sm:block" aria-hidden="true" />
      )}{" "}
      <div>
        <ReceiptAlertControl item={item} canWatch={canWatch} compact />
      </div>{" "}
      {road && road.visits.length > 1 ? (
        // The receipt's history, the way its public page draws it: closed by default, so the list stays short.
        <details className="group/fold sm:col-span-3">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold gap-1.5">
            {`Its road so far: ${road.visits.length} statuses since ${formatAsOf(road.visits[0]!.firstSeen) ?? road.visits[0]!.firstSeen}`}
            {" "}
            <FoldCaret />
          </summary>
          <ReceiptRoad
            road={receiptRoad(road.visits)}
            form={figures?.form ?? item.form}
            source={road.source}
            steps={steps ?? null}
            title="Its road so far"
            headingAs="h3"
          />
        </details>
      ) : null}
    </li>
  );
}

type Followed = NonNullable<FunctionReturnType<typeof api.caseReceipts.mine>>["followed"];

/** Receipts the account's address follows by email that no saved case holds: each with its status and its page. */
function FollowedByEmail({ followed }: { followed: Followed }): ReactNode {
  return (
    <div className="border-t-2 border-border px-5 pb-4 pt-3">
      <h3 className="text-sm font-bold">Followed by email{" "}</h3>{" "}
      <PagedList listClassName="divide-y divide-border" items={followed} noun="receipts" label="Receipts followed by email" render={(f) => (
          <li key={f.receipt} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
            <BoldPicture name="card" framed className="w-12 shrink-0 p-0.5" />{" "}
            <Link href={`/uscis-case-status?receipt=${encodeURIComponent(f.receipt)}`} className="font-mono text-base underline underline-offset-4" data-private>
              {f.receipt}
            </Link>{" "}
            {f.watch.group ? (
              <ReceiptStatusBadge grp={f.watch.group} />
            ) : (
              <>
                <span className="text-sm text-soft">{f.watch.state === "pending" ? "Waiting for the email's confirm link" : NEXT_CHECK}{" "}</span>{" "}
                <CheckNow receipt={f.receipt} />
              </>
            )}
          </li>
        )} />
    </div>
  );
}

export default function MyReceiptsWidget(): ReactNode {
  const list = useQuery(api.caseReceipts.mine);
  const room = useQuery(api.receiptPaste.room);
  const receipts: AppReceipt[] = list?.receipts ?? [];
  const key = receipts.map((r) => r.receipt).join(",");
  const { data, failed } = useReceiptFigures(null, key);
  const followed = list?.followed ?? [];
  if (!list || (receipts.length === 0 && followed.length === 0 && !room)) return null;
  const state: FiguresState = failed ? "failed" : data ? "ready" : "loading";
  const sampleUnreadable = data?.unreadable.includes("sample") ?? false;
  return (
    <section id="my-receipts" aria-labelledby="my-receipts-title" className={WIDGET_CONTAINER_CLASSES}>
      <WidgetHeader
        id="my-receipts-title"
        title="Your receipts"
        count={receipts.length + followed.length}
        action={<WidgetLink href="/uscis-case-status">Check another receipt</WidgetLink>}
      />
      {receipts.length > 0 ? (
        <PagedList listClassName="divide-y divide-border px-5" items={receipts} noun="receipts" label="Your receipts" render={(item) => (
            <MyReceiptRow
              key={`${item.caseId}:${item.receipt}`}
              item={item}
              figures={data?.figures[item.receipt]}
              state={state}
              sampleUnreadable={sampleUnreadable}
              canWatch={list.canWatch}
              road={data?.roads?.[item.receipt]}
              steps={data?.steps ?? null}
            />
          )} />
      ) : null}
      {followed.length > 0 ? <FollowedByEmail followed={followed} /> : null}{" "}
      {room ? <ReceiptPasteBox room={room} /> : null}{" "}
      <ReceiptCadenceLine className="border-t border-border px-5 py-2 text-sm" />{" "}
      {/* Several numbers at once: the search box takes a pasted list. */}
      <p className="border-t border-border px-5 py-1 text-sm">
        <PendingLink href="/case-search" className="link inline-flex min-h-11 items-center">
          Look up several numbers at once
        </PendingLink>
      </p>
    </section>
  );
}
