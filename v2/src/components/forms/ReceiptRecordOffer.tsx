"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { longDate } from "@convex/lib/months";
import { FORM_WORDS, type PickableForm } from "@convex/lib/roadNumbers";
import { FIELD_LABELS } from "@/lib/forms/case-form-schema";
import { receiptOffer, type OfferField } from "@/lib/forms/receiptOffer";
import type { KnownReceipt } from "@/lib/myCase/fillFromDol";

type Answer = { receipt: string; known: Pick<KnownReceipt, "form" | "status" | "statusOn" | "receivedOn"> | null; failed: boolean };

/**
 * Under an I-140's or I-485's receipt in the case form: what our records of USCIS's public pages hold for it
 * (/api/my-road/receipt), and one button that puts the received day and the service center in the boxes still empty.
 * Nothing is filled until it's pressed, nothing typed is replaced, and nothing is saved by it.
 */
export function ReceiptRecordOffer({
  field,
  typed,
  values,
  onFill,
}: {
  field: OfferField;
  typed: string | undefined;
  values: Readonly<Record<string, unknown>>;
  onFill: (field: string, value: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [filled, setFilled] = useState<{ receipt: string; count: number } | null>(null);
  const receipt = (typed ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z]{3}\d{10}$/.test(receipt)) return null;
  // An answer is about the number it was asked for: typing another one clears it.
  const got = answer?.receipt === receipt ? answer : null;

  async function look() {
    setBusy(true);
    setFilled(null);
    try {
      const r = await fetch(`/api/my-road/receipt?r=${receipt}`);
      if (!r.ok) throw new Error(`receipt ${r.status}`);
      const read = (await r.json()) as { known: boolean } & KnownReceipt;
      setAnswer({ receipt, known: read.known ? read : null, failed: false });
    } catch {
      setAnswer({ receipt, known: null, failed: true });
    } finally {
      setBusy(false);
    }
  }

  const offer = got && !got.failed ? receiptOffer(field, receipt, got.known ?? { form: null, receivedOn: null }, values) : null;
  const formWords = (form: string) => FORM_WORDS[form as PickableForm] ?? form;

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" className="min-h-11" onClick={() => void look()} disabled={busy}>
        {busy ? "Reading the record" : "Look up this receipt"}
      </Button>{" "}
      <div role="status" className="space-y-2 text-sm">
        {got?.failed ? <p>Our records couldn&apos;t be read just now. Try again in a minute.</p> : null}
        {got && !got.failed && !got.known ? <p>Our sample of USCIS&apos;s case status page hasn&apos;t reached this number yet.</p> : null}
        {offer?.wrongForm ? (
          <p className="text-data-warn-ink">
            {keepWhole(`USCIS files this receipt under another form: ${formWords(offer.wrongForm)}. Check the number against the notice.`)}
          </p>
        ) : null}
        {got?.known && offer && !offer.wrongForm ? (
          <p>
            {keepWhole(
              [
                got.known.form ? `Form ${got.known.form}.` : null,
                got.known.receivedOn ? `USCIS received it ${longDate(got.known.receivedOn)}.` : null,
                got.known.status ? `Last status seen: ${got.known.status}.` : null,
              ]
                .filter(Boolean)
                .join(" "),
            )}
          </p>
        ) : null}
        {filled?.receipt === receipt ? (
          <p>{`Filled in ${filled.count} ${filled.count === 1 ? "box" : "boxes"}. Check them against the notice before you save.`}</p>
        ) : null}
      </div>{" "}
      {offer && offer.fill.length > 0 ? (
        <div className="space-y-2 border-2 border-border bg-tint p-3">
          <ul className="space-y-1 text-sm">
            {offer.fill.map((f) => (
              <li key={f.field}>
                <KeepWhole>{FIELD_LABELS[f.field] ?? "Date"}</KeepWhole>:{" "}
                <span className="font-semibold">{/^\d{4}-/.test(f.value) ? longDate(f.value) : f.value}</span>{" "}
              </li>
            ))}
          </ul>{" "}
          <Button
            type="button"
            className="min-h-11"
            onClick={() => {
              for (const f of offer.fill) onFill(f.field, f.value);
              setFilled({ receipt, count: offer.fill.length });
            }}
          >
            {offer.fill.length === 1 ? "Use it" : "Use these"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
