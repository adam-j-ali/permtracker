"use client";

import type { ReactNode } from "react";
import { useQuery } from "convex/react";
import { IdentificationCardIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { UscisWatchForm } from "@/components/tools/UscisWatchForm";
import { WIDGET_CONTAINER_CLASSES } from "./widget-primitives";
import { KeepWhole } from "@/components/ui/keep-whole";

/**
 * For someone waiting on their own green card: a box for the receipt on their USCIS notice, with their own address
 * filled in, explained in full until the first receipt is in and shorter after (the green card home links here). Once it's followed it shows under
 * "Your receipts" with its status, its road and how far USCIS has got for its form; no PERM case needed.
 */
export function AddYourReceipt(): ReactNode {
  const list = useQuery(api.caseReceipts.mine);
  if (!list) return null;
  // With a receipt already in, the box stays (the green card home's "Add" link lands here), shorter.
  // Read as the green card home reads it: a backend a release behind answers without `followed`.
  const another = list.receipts.length > 0 || (list.followed ?? []).length > 0;
  return (
    <section
      id="add-receipt"
      data-tour="add-receipt"
      aria-labelledby="add-receipt-title"
      className={`${WIDGET_CONTAINER_CLASSES} scroll-mt-24`}
    >
      <div className="flex items-start gap-3 px-5 pt-5">
        <IdentificationCardIcon className="mt-0.5 size-6 shrink-0 text-primary-text" weight="bold" aria-hidden="true" />{" "}
        <div>
          <h2 id="add-receipt-title" className="font-heading text-lg font-bold leading-tight">
            {another ? "Add another USCIS receipt" : "Add your USCIS receipt"}
          </h2>{" "}
          {another ? null : (
          <p className="mt-1 text-sm text-muted-foreground">
            <KeepWhole>
              {"It's the number at the top of your I-797 notice, three letters and ten digits. You'll see its " +
                "status, every change USCIS makes and how far USCIS has got for your form, and get an email when " +
                "it moves."}
            </KeepWhole>
          </p>
          )}
        </div>
      </div>{" "}
      <div className="px-5 pb-5">
        <UscisWatchForm source="dashboard-own-case" defaultEmail={list.email ?? undefined} className="mt-4" />
      </div>
    </section>
  );
}
