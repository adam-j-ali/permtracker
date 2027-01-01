"use client";

import { useMutation } from "convex/react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useFocusNext } from "@/components/ui/use-focus-next";
import { caseWriteErrorMessage } from "@/lib/caseWriteErrors";
import type { AccountNumberRow } from "@/lib/numberStatuses";
import { toast } from "@/lib/toast";
import { api } from "@convex/_generated/api";

import { stopPhone } from "./NumberAlerts";
import type { ThisBrowser } from "./useThisBrowser";

/** Take a number out of the account, asked once: off its case, with its alerts, while the case and its dates stay. */
export function RemoveNumber({ row, browser, onRemoved }: { row: AccountNumberRow; browser: ThisBrowser; onRemoved: () => void }) {
  const remove = useMutation(api.accountNumbers.remove);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const focusNext = useFocusNext();
  const ask = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const label = `${row.form} ${row.number}`;

  if (!asking) {
    return (
      <Button
        ref={ask}
        variant="link"
        className="min-h-11 px-0 text-base font-semibold"
        aria-label={`Remove ${label}`}
        onClick={() => {
          focusNext(() => keep.current);
          setAsking(true);
        }}
      >
        Remove
      </Button>
    );
  }

  const press = async () => {
    setBusy(true);
    try {
      await stopPhone(row, browser);
      await remove({ caseId: row.caseId, number: row.number });
      toast.success(`${row.number} is removed.`);
      onRemoved();
    } catch (error) {
      toast.error(caseWriteErrorMessage(error, "The number couldn't be removed. Try again."));
      setBusy(false);
    }
  };
  return (
    <div role="group" aria-label={`Remove ${label}?`} className="w-full space-y-3 bg-tint p-4">
      <p className="text-base">{row.caseId ? "Take this number off its case and stop its alerts? The case and its dates stay." : "Stop this number's alerts and take the number off your list?"}</p>{" "}
      <div className="flex flex-wrap gap-3">
        <Button variant="destructive" size="sm" className="min-h-11" loading={busy} onClick={press}>
          Remove the number
        </Button>{" "}
        <Button
          ref={keep}
          variant="outline"
          size="sm"
          className="min-h-11"
          disabled={busy}
          onClick={() => {
            focusNext(() => ask.current);
            setAsking(false);
          }}
        >
          Keep it
        </Button>
      </div>
    </div>
  );
}
