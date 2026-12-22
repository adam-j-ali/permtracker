"use client";

/**
 * The case's USCIS receipts on its green card tab: each one's status, its email alert, its block and the receipt
 * month USCIS has reached for its form (src/components/receipts/ReceiptParts.tsx), then each block the receipts sit in
 * once, with its follow and its check request, the parts the block's own page uses. Nothing shows for a case with no
 * receipt number that can be looked up: the tab's own rows already ask for them.
 */

import { useQuery } from "convex/react";
import { ReceiptIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { ReceiptPanel, type AppReceipt } from "@/components/receipts/ReceiptParts";
import { useReceiptFigures } from "@/components/receipts/useReceiptFigures";
import { keepWhole } from "@/components/ui/keep-whole";
import { andList } from "@/lib/describe";
import { BlockFollowAndCheck } from "@/components/uscis/BlockFollowAndCheck";
import { blockOfReceipt } from "@/lib/myReceipts";

export function CaseReceiptsCard({ caseId }: { caseId: Id<"cases"> }) {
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
    const at = blocks.get(b) ?? { every: figures?.block?.every ?? false, forms: [] };
    at.forms.push(figures?.form ?? r.form);
    blocks.set(b, at);
  }

  return (
    <section aria-labelledby="case-receipts-title" className="detail-card">
      <div className="detail-card-head ch-i485">
        <h2 id="case-receipts-title" className="flex items-center gap-1.5">
          <ReceiptIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Your receipts at USCIS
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
          />
        ))}
        {[...blocks].map(([block, at]) => (
          <div key={block} className="border-2 border-border bg-tint p-4">
            <h3 className="font-heading text-lg font-bold">{`Follow ${block}`}</h3>{" "}
            <p className="mt-1 text-base">{keepWhole(`It holds your ${andList(at.forms)}.`)}</p>{" "}
            <div className="mt-3">
              <BlockFollowAndCheck bare block={block} again={at.every} source="app-case" defaultEmail={list.email ?? ""} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
