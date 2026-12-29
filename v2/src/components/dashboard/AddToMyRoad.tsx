"use client";

import { PathIcon } from "@phosphor-icons/react";
import { useId, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { AccountPasteButton } from "@/components/cases/AccountPasteButton";
import { ReceiptPasteBox } from "@/components/receipts/ReceiptPasteBox";
import { Button } from "@/components/ui/button";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { FIELD_BOX } from "@/lib/fieldBox";
import { useOpenRoads, withoutOwnKinds } from "@/hooks/useOpenRoads";
import { MY_CASE_CHOICES } from "@/lib/myCase/choices";
import { pushWithProgress } from "@/lib/navigationProgress";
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
      <OtherForm />{" "}
      <ErrorBoundary fallback={<></>}>
        <ManyReceipts />
      </ErrorBoundary>
    </section>
  );
}

/** A case on any other USCIS form, kept on its own (convex/lib/otherForm.ts): the form is picked here, and its page asks
 * for the receipt number and the days. Offered only while its road is open. */
function OtherForm(): ReactNode {
  const openRoads = useOpenRoads();
  const start = useMutation(api.myRoad.start);
  const router = useRouter();
  const id = useId();
  const [form, setForm] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!openRoads.other) return null;
  const add = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const { caseId } = await start({ basis: "other", form });
      pushWithProgress(router, `/cases/${caseId}`);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <Way title="Another USCIS form?">
      <label htmlFor={id} className="block text-sm font-semibold">
        Which form
      </label>{" "}
      <select id={id} value={form} onChange={(e) => setForm(e.target.value)} className={cn("w-full", FIELD_BOX)}>
        <option value="">Choose one</option>
        {withoutOwnKinds(MY_CASE_CHOICES.otherForm!, openRoads).map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>{" "}
      <Button variant="outline" onClick={() => void add()} disabled={!form} loading={busy}>
        Add it
      </Button>{" "}
      {failed ? <p className="text-sm font-semibold text-data-warn-ink">That didn&apos;t open just now. Try again in a minute.</p> : null}
    </Way>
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
