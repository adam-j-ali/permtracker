"use client";

import { useEffect, useState } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { askDolRecord, type DolRecordAnswer } from "@/lib/dolRecordAnswer";

import { LcaPayLater, LcaPlaceAndPay } from "./LcaPlaceAndPay";

/** The place and pay of a saved case's LCA, from DOL's record of its number. Nothing when it couldn't be read. */
export function SavedLcaPay({ caseNumber, className }: { caseNumber: string; className?: string }) {
  const [got, setGot] = useState<{ caseNumber: string; answer: DolRecordAnswer | null } | null>(null);
  useEffect(() => {
    let live = true;
    void askDolRecord(caseNumber).then((answer) => {
      if (live) setGot({ caseNumber, answer });
    });
    return () => {
      live = false;
    };
  }, [caseNumber]);

  if (got?.caseNumber !== caseNumber) return <Skeleton className="mt-3 h-24 w-full" />;
  if (!got.answer) return null;
  return got.answer.pay ? (
    // What a person is paid is theirs: the screen-sharing mask covers it.
    <div className={className} data-private>
      <LcaPlaceAndPay pay={got.answer.pay} />
    </div>
  ) : (
    <LcaPayLater className={className} />
  );
}
