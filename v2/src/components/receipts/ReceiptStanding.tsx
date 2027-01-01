"use client";

/**
 * A receipt on the person's own case: where it stands among the cases filed its month, said outright, then its
 * timeline and how long the next step usually takes, folded. The same parts and figures the case manager's receipt
 * card draws (ReceiptParts), from /api/my-receipts. Nothing where our checks hold nothing about it.
 */

import { ReceiptMonthLine } from "@/components/receipts/ReceiptParts";
import { Fold } from "@/components/ui/fold";
import { ReceiptRoad } from "@/components/uscis/ReceiptRoad";
import type { FiledWith } from "@/lib/i485FiledWith";
import type { MyReceiptsPayload } from "@/lib/myReceipts";
import { receiptRoad } from "@/lib/uscisSteps";

export function ReceiptStanding({ receipt, form, payload, filedWith }: { receipt: string; form: string; payload: MyReceiptsPayload | null; filedWith?: FiledWith | null }) {
  const figures = payload?.figures?.[receipt];
  const road = payload?.roads?.[receipt];
  if (!figures?.cohort && !road) return null;
  return (
    <div className="mt-3">
      {/* The person's own page shows no alert here, so the status is the one our checks last saw. */}
      <ReceiptMonthLine form={form} watch={null} figures={figures} filedWith={filedWith} />{" "}
      {road ? (
        <Fold name="receipt-road" summary="Receipt timeline from our checks">
          <ReceiptRoad road={receiptRoad(road.visits)} form={figures?.form ?? form} source={road.source} steps={payload?.steps ?? null} title="Receipt timeline" headingAs="h4" />
        </Fold>
      ) : null}
    </div>
  );
}
