"use client";

/**
 * The case's USCIS receipts on its green card tab: each one's status, its email alert, its block and the receipt
 * month USCIS has reached for its form (src/components/receipts/ReceiptParts.tsx), then each block the receipts sit in
 * once, with its follow and its check request, the parts the block's own page uses. Nothing shows for a case with no
 * receipt number that can be looked up: the tab's own rows already ask for them.
 */

import Link from "next/link";
import { useQuery } from "convex/react";
import { ReceiptIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Doc, Id } from "@convex/_generated/dataModel";
import { ReceiptPanel, ReceiptStatusBadge, type AppReceipt } from "@/components/receipts/ReceiptParts";
import { ReceiptCadenceLine } from "@/components/uscis/ReceiptCadenceLine";
import { useReceiptFigures } from "@/components/receipts/useReceiptFigures";
import { keepWhole } from "@/components/ui/keep-whole";
import { BlockFollowAndCheck } from "@/components/uscis/BlockFollowAndCheck";
import { dolCasePageHref, receiptPageHref } from "@/lib/cases/publicLinks";
import { blockOfReceipt, shownStatus } from "@/lib/myReceipts";
import { longDate } from "@convex/lib/months";
import { andWords } from "@convex/lib/format";

/** What a green card case holds of the steps on each side of its I-140, from its own record. */
export type I140Neighbours = Pick<Doc<"cases">, "caseNumber" | "eta9089FilingDate" | "eta9089CertificationDate" | "i485FilingDate" | "i485ReceiptNumber">;

/** The same case's PERM and I-485, beside its I-140's result. Null when the case holds neither. */
function I140Beside({ of, i485Group }: { of: I140Neighbours; i485Group: string | null }) {
  const permDay = of.eta9089CertificationDate
    ? `Certified ${longDate(of.eta9089CertificationDate)}`
    : of.eta9089FilingDate
      ? `Filed ${longDate(of.eta9089FilingDate)}`
      : null;
  const permHref = dolCasePageHref(of.caseNumber);
  const i485Href = receiptPageHref(of.i485ReceiptNumber);
  const perm = permDay !== null || permHref !== null;
  const adjust = Boolean(of.i485FilingDate) || i485Href !== null;
  if (!perm && !adjust) return null;
  return (
    <div>
      <h4 className="text-sm font-bold text-muted-foreground">On the same case</h4>{" "}
      <dl className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {perm ? (
          <div className="border-2 border-border bg-tint p-3">
            <dt className="font-bold">PERM</dt>{" "}
            <dd className="mt-1 text-base">
              {permDay}{" "}
              {permHref ? (
                <Link href={permHref} className="link flex min-h-11 items-center font-mono text-sm" data-private>
                  {of.caseNumber}
                </Link>
              ) : null}
            </dd>
          </div>
        ) : null}{" "}
        {adjust ? (
          <div className="border-2 border-border bg-tint p-3">
            <dt className="font-bold">{keepWhole("I-485")}</dt>{" "}
            <dd className="mt-1 text-base">
              {i485Group ? <ReceiptStatusBadge grp={i485Group} /> : of.i485FilingDate ? `Filed ${longDate(of.i485FilingDate)}` : null}{" "}
              {i485Href ? (
                <Link href={i485Href} className="link flex min-h-11 items-center font-mono text-sm" data-private>
                  {of.i485ReceiptNumber}
                </Link>
              ) : null}
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

export function CaseReceiptsCard({ caseId, neighbours }: { caseId: Id<"cases">; neighbours?: I140Neighbours }) {
  const list = useQuery(api.caseReceipts.forCase, { caseId });
  const receipts: AppReceipt[] = list?.receipts ?? [];
  const key = receipts.map((r) => r.receipt).join(",");
  const { data, failed } = useReceiptFigures(caseId, key);
  if (!list || receipts.length === 0) return null;

  const state = failed ? "failed" : data ? "ready" : "loading";
  const sampleUnreadable = data?.unreadable.includes("sample") ?? false;
  // Each block once, with the forms of this case's receipts in it.
  const blocks = new Map<string, { every: boolean; forms: string[] }>();
  for (const r of receipts) {
    const b = blockOfReceipt(r.receipt);
    if (!b) continue;
    const figures = data?.figures[r.receipt];
    const at = blocks.get(b) ?? { every: figures?.coverage?.every ?? false, forms: [] };
    at.forms.push(figures?.form ?? r.form);
    blocks.set(b, at);
  }

  const i485 = receipts.find((r) => r.field === "i485ReceiptNumber");
  const i485Seen = i485 ? shownStatus(i485.watch.state === "on" ? i485.watch : null, data?.figures[i485.receipt]?.seen ?? null) : null;

  return (
    <section aria-labelledby="case-receipts-title" className="detail-card">
      <div className="detail-card-head ch-i485">
        <h2 id="case-receipts-title" className="flex items-center gap-1.5">
          <ReceiptIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Receipts at USCIS
        </h2>
      </div>
      <div className="space-y-4 p-4">
        {receipts.map((item) => (
          <ReceiptPanel
            key={item.receipt}
            item={item}
            figures={data?.figures[item.receipt]}
            state={state}
            sampleUnreadable={sampleUnreadable}
            canWatch={list.canWatch}
            road={data?.roads?.[item.receipt]}
            steps={data?.steps ?? null}
            around={data?.around?.[item.receipt]}
            beside={
              neighbours && item.field === "i140ReceiptNumber" ? (
                <I140Beside of={neighbours} i485Group={i485Seen?.grp ?? null} />
              ) : null
            }
          />
        ))}
        <ReceiptCadenceLine className="text-base" offer={receipts.some((r) => r.watch.state !== "on")} />{" "}
        {[...blocks].map(([block, at]) => (
          <div key={block} className="border-2 border-border bg-tint p-4">
            <h3 className="font-heading text-lg font-bold">{`Follow ${block}`}</h3>{" "}
            <p className="mt-1 text-base">{keepWhole(`This case's ${andWords(at.forms)} ${at.forms.length === 1 ? "is" : "are"} in this block.`)}</p>{" "}
            <div className="mt-3">
              <BlockFollowAndCheck bare block={block} again={at.every} source="app-case" defaultEmail={list.email ?? ""} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
