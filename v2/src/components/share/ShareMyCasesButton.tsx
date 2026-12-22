"use client";

import { useId, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ShareNetworkIcon } from "@phosphor-icons/react";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import { caseCards, type CaseCard } from "@/lib/myCase/caseCards";
import type { ReceiptWatchReading } from "@/lib/myReceipts";

const ShareMyCases = dynamic(() => import("./ShareMyCases").then((m) => m.ShareMyCases), {
  ssr: false,
  loading: () => <p className="text-base">Drawing your picture&hellip;</p>,
});

/**
 * The person's cases a line per form, with what the receipt alert last read for each receipt and the newest coded
 * update they saved from their own USCIS account.
 */
export function useCaseCards(cases: readonly (Record<string, unknown> & { _id: string })[], today: string): CaseCard[] {
  const mine = useQuery(api.caseReceipts.mine);
  const saved = useQuery(api.uscisAccountReads.updatesMine, {});
  return useMemo(() => {
    const watches = new Map<string, ReceiptWatchReading>();
    for (const r of mine?.receipts ?? []) if (r.watch.state === "on") watches.set(r.receipt, r.watch);
    const updates = new Map<string, { code: string; on: string }>();
    // Each receipt's lines come newest first; the newest with a code is the one people name.
    for (const r of saved?.receipts ?? []) {
      const newest = r.lines.find((l) => l.code !== null);
      if (newest?.code) updates.set(r.receipt, { code: newest.code, on: newest.on });
    }
    return caseCards(cases, today, watches, updates);
  }, [cases, mine, saved, today]);
}

/** One tap to a picture of every case the person keeps, made in their browser. Nothing until something is filed. */
export function ShareMyCasesButton({ cards, today }: { cards: readonly CaseCard[]; today: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (cards.length === 0) return null;
  return (
    <div className="w-full">
      <Button type="button" variant="outline" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <ShareNetworkIcon className="size-5" weight="bold" aria-hidden="true" /> Share my cases
      </Button>{" "}
      <div id={id} hidden={!open} className="mt-4 max-w-xl">
        {open ? <ShareMyCases cards={cards} today={today} /> : null}
      </div>
    </div>
  );
}
