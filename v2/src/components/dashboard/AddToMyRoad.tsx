"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { AccountPasteButton } from "@/components/cases/AccountPasteButton";
import { GreenCardCollage } from "@/components/greenCard/GreenCardCollage";
import { StartAtStep } from "@/components/greenCard/StartAtStep";
import { ReceiptPasteBox } from "@/components/receipts/ReceiptPasteBox";
import { BoldPicture, pictureGround } from "@/components/ui/bold-picture";
import { Button } from "@/components/ui/button";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { FIELD_BOX } from "@/lib/fieldBox";
import { useOpenRoads, withoutOwnKinds } from "@/hooks/useOpenRoads";
import { MY_CASE_CHOICES } from "@/lib/myCase/choices";
import { pushWithProgress } from "@/lib/navigationProgress";
import { cn } from "@/lib/utils";
import { RoadNumberForm } from "./RoadNumberForm";
import { StartFromDates } from "./StartFromDates";
import type { BoldPictureName } from "@/lib/boldPictures";
import { BAND_TITLE, CARD_TITLE } from "@/lib/pageTitle";

/** What the number is worth, said in the pictures the filled road uses. */
const GIVES: readonly { picture: BoldPictureName; text: string }[] = [
  { picture: "queue", text: "How many cases are ahead of yours" },
  { picture: "date", text: "When you'll likely hear" },
  { picture: "email", text: "An email when your case moves" },
];

/**
 * Every way to add a case of one's own: any number (RoadNumberForm, convex/myRoad.ts), where a
 * PERM case, a wage request or a USCIS receipt lands on its step of the road, its dates fill in and its alert starts;
 * no number, only dates; and everything at once from the person's USCIS account. Setup's "Add your case" step uses the
 * same form.
 *
 * `welcome` is the empty home's (WaitingHome): the box beside a drawn sample of what it fills in, then the road itself
 * to tap for someone with no number (StartAtStep).
 */
export function AddToMyRoad({
  className,
  initialNumber,
  offerOpen = false,
  onAdded,
  welcome = false,
}: {
  className?: string;
  initialNumber?: string;
  /** Offers the case a number went on once it's added, where the page itself doesn't show it. */
  offerOpen?: boolean;
  onAdded?: (message: string) => void;
  welcome?: boolean;
}): ReactNode {
  const canPaste = useQuery(api.uscisAccountReads.pasteSaveIsOpen) === true;
  const openRoads = useOpenRoads();
  const boxRef = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState<string | null>(null);
  const number = (
    <>
      {hint ? <p className="mt-4 text-base font-semibold">{hint}</p> : null}{" "}
      <RoadNumberForm className="mt-5" initialNumber={initialNumber} offerOpen={offerOpen} offerDates={false} onAdded={onAdded} />
    </>
  );
  const ways = [!welcome, canPaste, openRoads.other].filter(Boolean).length;
  return (
    <section
      id="add-receipt"
      data-tour="add-receipt"
      aria-labelledby="add-to-road-title"
      className={cn("scroll-mt-24 space-y-6", className)}
    >
      {welcome ? (
        <div ref={boxRef} className="object object-mine grid grid-cols-1 overflow-clip [&>*]:min-w-0 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="flex flex-col justify-center p-5 sm:p-8 lg:p-10">
            <h2 id="add-to-road-title" className={BAND_TITLE}>
              One number fills in your whole road
            </h2>{" "}
            {number}{" "}
            <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:mt-8 [&>*]:min-w-0">
              {GIVES.map((g) => (
                <li key={g.picture} className="flex items-center gap-3 text-base font-semibold leading-snug sm:flex-col sm:items-start">
                  <BoldPicture name={g.picture} flat eager framed className="w-16 shrink-0 sm:w-20" /> <span>{g.text}</span>
                </li>
              ))}
            </ul>
          </div>{" "}
          <div className="border-t-2 border-foreground bg-(--ground) p-5 pb-7 dark:bg-(--ground-dark) sm:p-8 lg:border-l-2 lg:border-t-0" style={pictureGround("phones")}>
            <GreenCardCollage className="mx-auto max-w-xl" />
          </div>
        </div>
      ) : (
        <div className="object object-mine p-5 sm:p-6">
          <h2 id="add-to-road-title" className={CARD_TITLE}>
            Have a case or receipt number?
          </h2>{" "}
          {number}
        </div>
      )}{" "}
      {welcome ? (
        <StartAtStep
          onAdded={onAdded}
          onNeedsNumber={(words) => {
            setHint(words);
            boxRef.current?.querySelector("input")?.focus();
          }}
        />
      ) : null}{" "}
      {/* By the column's own width: beside the app's menu, a wide window can still leave each card too narrow for its button. */}
      <div className="@container">
      <div className={cn("grid grid-cols-1 gap-6 [&>*]:min-w-0", ways > 1 && "@[54rem]:grid-cols-2")}>
        {welcome ? null : (
          <Way picture="month" title="No number?" line="Start from the days you know. The number can come later.">
            <StartFromDates asButton />
          </Way>
        )}{" "}
        {canPaste ? (
          <Way picture="phone" title="Have a USCIS account?" line="Paste your USCIS account page, and every case on the page is added at once.">
            <AccountPasteButton from="home" asButton>
              Add all your cases
            </AccountPasteButton>
          </Way>
        ) : null}{" "}
        <OtherForm />
      </div>
      </div>{" "}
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
    <Way picture="folder" title="Another USCIS form?">
      <label htmlFor={id} className="sr-only">
        Which form
      </label>{" "}
      <select id={id} value={form} onChange={(e) => setForm(e.target.value)} className={cn("w-full", FIELD_BOX)}>
        <option value="">Choose the form</option>
        {withoutOwnKinds(MY_CASE_CHOICES.otherForm!, openRoads).map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>{" "}
      <Button variant="outline" onClick={() => void add()} disabled={!form} loading={busy}>
        Add this form
      </Button>{" "}
      {failed ? <p className="text-sm font-semibold text-data-warn-ink">That didn&apos;t open just now. Try again in a minute.</p> : null}
    </Way>
  );
}

/** A second way in: its picture on its own ground, the question it answers, and its one button. */
function Way({ picture, title, line, children }: { picture: BoldPictureName; title: string; line?: string; children: ReactNode }) {
  return (
    <div className="object grid grid-cols-[6.5rem_minmax(0,1fr)] [&>*]:min-w-0 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <span className="flex items-center border-r-2 border-foreground bg-(--ground) p-2 dark:bg-(--ground-dark) sm:p-4" style={pictureGround(picture)}>
        <BoldPicture name={picture} className="w-full" />
      </span>{" "}
      <div className="flex min-w-0 flex-col items-start justify-center gap-3 p-4 sm:p-5 [&>*]:max-w-full">
        <div>
          <h3 className="font-heading text-lg font-bold leading-tight">{title}</h3> {line ? <p className="mt-1 text-base text-soft">{line}</p> : null}
        </div>{" "}
        {children}
      </div>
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
