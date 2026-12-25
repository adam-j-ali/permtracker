"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { BellRingingIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { LiveTag } from "@/components/data/LiveTag";
import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { caseWriteErrorMessage } from "@/lib/caseWriteErrors";
import { formatAsOf } from "@/lib/dolFormat";
import { toast } from "@/lib/toast";
import { easternDay } from "@/lib/time";

/**
 * The status alert for the person's own I-589, off until they press the button (convex/caseReceipts.ts asylumAlert says
 * whether there's one to offer). It never shows the number: the step above does.
 */
export function AsylumReceiptAlert({ caseId, className }: { caseId: Id<"cases">; className?: string }) {
  const alert = useQuery(api.caseReceipts.asylumAlert, { caseId });
  const watch = useMutation(api.caseReceipts.watchAsylum);
  const stop = useMutation(api.caseReceipts.stop);
  const [busy, setBusy] = useState(false);
  if (!alert) return null;
  const { state, status, checkedAt } = alert.watch;

  const press = async () => {
    setBusy(true);
    try {
      const r = state === "off" ? await watch({ caseId }) : await stop({ receipt: alert.receipt });
      if (state === "off") trackAlertSignup("uscis", r.state === "off" ? "refused" : "accepted", { source: "app-case" });
      toast.success(state !== "off" ? "We've stopped the emails about your I-589." : r.state === "on" ? "We'll email you when USCIS changes your I-589's status." : r.message);
    } catch (error) {
      toast.error(caseWriteErrorMessage(error, "The alert couldn't be changed. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const read = status && checkedAt ? `USCIS shows “${status}”, checked ${formatAsOf(easternDay(checkedAt)) ?? easternDay(checkedAt)}. ` : "";
  return (
    <div className={className}>
      <p className="text-base leading-relaxed">
        {read ? <LiveTag at={checkedAt} className="mr-2" /> : null}
        <KeepWhole>
          {state === "off"
            ? "We can check your I-589 with USCIS every hour and email you when its status changes."
            : state === "pending"
              ? "Check your inbox to confirm the alert for your I-589."
              : `${read}We check your I-589 with USCIS every hour and email you when its status changes.`}
        </KeepWhole>
      </p>{" "}
      {state === "off" && !alert.canWatch ? (
        <p className="mt-1 text-base">Add an email address to your account to get it.</p>
      ) : (
        <Button size="sm" variant={state === "off" ? "default" : "outline"} className="mt-2 min-h-11" loading={busy} onClick={press}>
          {state === "off" ? <BellRingingIcon aria-hidden="true" className="size-4" /> : null}
          {state === "off" ? "Email me changes" : "Stop these emails"}
        </Button>
      )}
    </div>
  );
}
