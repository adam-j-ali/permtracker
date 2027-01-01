"use client";

/**
 * Follow many USCIS receipts at once: paste the numbers, see how many were read, follow them by email at the account's
 * own address (convex/receiptPaste.ts). Only the numbers read leave the box, never the rest of what was pasted. Folded
 * until opened, and absent while its switch is off.
 */
import { CaretDownIcon } from "@phosphor-icons/react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useId, useState, type ReactNode } from "react";

import { api } from "@convex/_generated/api";
import { MAX_PASTED_RECEIPTS, MAX_RECEIPTS_A_PASTE, receiptsInText } from "@convex/lib/receiptPaste";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { caseWriteErrorMessage } from "@/lib/caseWriteErrors";
import { cn } from "@/lib/utils";
import { EXAMPLE_ONLINE_RECEIPT, EXAMPLE_RECEIPT } from "@/lib/uscis/exampleReceipts";
import { CharLimit } from "@/components/ui/char-limit";
import { LIST_TEXT_MAX } from "@/lib/caseList";

type Room = NonNullable<FunctionReturnType<typeof api.receiptPaste.room>>;
type Reply = FunctionReturnType<typeof api.receiptPaste.add>;

const numbers = (n: number) => `${n} ${n === 1 ? "number" : "numbers"}`;

/** What a paste did, a sentence for each thing that happened. */
export function pasteSaid(r: Reply, email: string): string {
  return [
    r.added > 0 ? `We'll email ${email} when USCIS changes the status of ${r.added === 1 ? "that receipt" : `those ${r.added} receipts`}.` : "",
    r.already > 0 ? `You already follow ${numbers(r.already)}.` : "",
    r.overLimit > 0 ? `We left out ${numbers(r.overLimit)}: your account is at its limit. Stop one to follow another.` : "",
    r.full > 0 ? `We couldn't add ${numbers(r.full)}: we're watching as many receipts as we can right now. Try again in a few days.` : "",
    r.unreadable > 0 ? `We couldn't read ${numbers(r.unreadable)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function ReceiptPasteBox({
  room,
  className,
  children,
}: {
  room: Room;
  className?: string;
  /** At the end of the opened part. */
  children?: ReactNode;
}) {
  const add = useMutation(api.receiptPaste.add);
  const boxId = useId();
  const hintId = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; failed: boolean } | null>(null);
  const found = receiptsInText(text);
  const now = found.slice(0, MAX_RECEIPTS_A_PASTE);
  const later = found.slice(MAX_RECEIPTS_A_PASTE);

  const follow = async () => {
    setBusy(true);
    setSaid(null);
    try {
      const reply = await add({ receipts: now });
      setSaid({ text: pasteSaid(reply, room.email), failed: false });
      // The ones past a paste's limit stay in the box, ready for the next press.
      setText(later.join("\n"));
    } catch (error) {
      setSaid({ text: caseWriteErrorMessage(error, "Your numbers couldn't be added. Try again."), failed: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className={cn("group/paste border-t border-border px-5 py-1 first:border-t-0", className)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
        <span>Follow many receipts by email</span>{" "}
        <CaretDownIcon weight="bold" aria-hidden="true" className="ml-auto size-4 shrink-0 fold-caret" />
      </summary>{" "}
      {!room.verified ? (
        <p className="pb-4 text-sm">{`Confirm ${room.email} first. Then you can paste your numbers here.`}</p>
      ) : (
        <div className="pb-4">
          <Label htmlFor={boxId} className="text-base font-semibold">
            Paste your receipt numbers
          </Label>{" "}
          <CharLimit max={LIST_TEXT_MAX}>
            <textarea
              id={boxId}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setSaid(null);
              }}
              rows={5}
              autoComplete="off"
              spellCheck={false}
              aria-describedby={hintId}
              placeholder={`${EXAMPLE_ONLINE_RECEIPT}\n${EXAMPLE_RECEIPT}`}
              data-private
              className="mt-2 block w-full min-w-0 border-2 border-input bg-card p-3 font-mono text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </CharLimit>{" "}
          <p id={hintId} className="mt-2 text-sm text-muted-foreground">
            {found.length === 0
              ? `Up to ${MAX_RECEIPTS_A_PASTE} at a time and ${MAX_PASTED_RECEIPTS} in all. You have room for ${room.left} more.`
              : later.length === 0
                ? `${numbers(found.length)} found.`
                : `${numbers(found.length)} found. We'll add the first ${MAX_RECEIPTS_A_PASTE}, and the rest stay here for the next go.`}
          </p>{" "}
          <Button type="button" className="mt-3 min-h-11" disabled={now.length === 0} loading={busy} onClick={follow} data-ph-capture-attribute-cta="app-receipt-paste">
            {now.length === 0 ? "Follow by email" : `Follow ${numbers(now.length)} by email`}
          </Button>{" "}
          <p role="status" className={`text-sm ${said ? "mt-3" : ""} ${said?.failed ? "text-destructive" : ""}`} data-private>
            {said?.text}
          </p>{" "}
          <p className="mt-3 text-sm text-muted-foreground">Save a number on a case at any time, and the number moves to that case with the emails still on.</p>
        </div>
      )}{" "}
      {children}
    </details>
  );
}
