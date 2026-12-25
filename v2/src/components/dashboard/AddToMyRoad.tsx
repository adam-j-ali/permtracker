"use client";

import { PathIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { AccountPasteButton } from "@/components/cases/AccountPasteButton";
import { ReceiptPasteBox } from "@/components/receipts/ReceiptPasteBox";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { cn } from "@/lib/utils";
import { RoadNumberForm } from "./RoadNumberForm";
import { StartFromDates } from "./StartFromDates";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * Every way to add a case of one's own: any number (RoadNumberForm, convex/myRoad.ts), where a
 * PERM case, a wage request or a USCIS receipt lands on its step of the road, its dates fill in and its alert starts;
 * no number, only dates; and everything at once from the person's USCIS account. Setup's "Add your case" step uses the
 * same form.
 */
export function AddToMyRoad({
  className,
  initialNumber,
  offerOpen = false,
  onAdded,
}: {
  className?: string;
  initialNumber?: string;
  /** Offers the case a number went on once it's added, where the page itself doesn't show it. */
  offerOpen?: boolean;
  onAdded?: (message: string) => void;
}): ReactNode {
  const canPaste = useQuery(api.uscisAccountReads.pasteSaveIsOpen) === true;
  return (
    <section
      id="add-receipt"
      data-tour="add-receipt"
      aria-labelledby="add-to-road-title"
      className={cn("scroll-mt-24 space-y-4", className)}
    >
      <div className="object object-mine p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <PathIcon className="size-6 shrink-0 text-primary-text" weight="bold" aria-hidden="true" />{" "}
          <h2 id="add-to-road-title" className={CARD_TITLE}>
            Have a case or receipt number?
          </h2>
        </div>{" "}
        <RoadNumberForm className="mt-5" initialNumber={initialNumber} offerOpen={offerOpen} offerDates={false} onAdded={onAdded} />
      </div>{" "}
      <div className={cn("grid grid-cols-1 gap-4 [&>*]:min-w-0", canPaste && "sm:grid-cols-2")}>
        <Way title="No number?">
          <StartFromDates asButton />
        </Way>{" "}
        {canPaste ? (
          <Way title="Have a USCIS account?">
            <AccountPasteButton from="home" asButton>
              Add it all
            </AccountPasteButton>
          </Way>
        ) : null}
      </div>{" "}
      <ErrorBoundary fallback={<></>}>
        <ManyReceipts />
      </ErrorBoundary>
    </section>
  );
}

/** A second way in: the question it answers and its one button. */
function Way({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2 border-2 border-border bg-card p-4">
      <h3 className="font-heading text-lg font-bold leading-tight">{title}</h3> {children}
    </div>
  );
}

/** Several receipts at once, each followed by email without a place on the road: a family's, a group's. */
function ManyReceipts(): ReactNode {
  const room = useQuery(api.receiptPaste.room);
  return room ? (
    <div className="border-t-2 border-border">
      <ReceiptPasteBox room={room} />
    </div>
  ) : null;
}
