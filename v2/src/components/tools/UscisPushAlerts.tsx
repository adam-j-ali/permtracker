"use client";

import { USCIS_PUSH_ON } from "@/lib/alertChannels";
import { BrowserPushAlert } from "./BrowserPushAlert";

/**
 * A browser notification for a USCIS receipt's status (convex/uscisPushAlerts.ts) or a receipt block's news
 * (convex/blockPushAlerts.ts), folded under the email form. Nothing renders while USCIS_PUSH_ON is off.
 */

const ADDRESS = "No email and no account. The browser gives this site an address for the browser alone.";
const WAY_OUT = "Turn it off here or in the browser's settings.";

export function ReceiptPushAlert({ receipt, className }: { receipt: string; className?: string }) {
  if (!USCIS_PUSH_ON) return null;
  return (
    <BrowserPushAlert
      subscribePath="/uscis-alert/push"
      stopPath="/uscis-alert/push/stop"
      fields={{ receipt }}
      summary="Or a browser notification"
      explanation={`${ADDRESS} We check the receipt with USCIS every 4 hours, and one notification goes out when its status changes. ${WAY_OUT}`}
      onMessage="This browser will be notified when USCIS changes this receipt's status."
      className={className}
    />
  );
}

export function BlockPushAlert({ block, form, className }: { block: string; form?: string; className?: string }) {
  if (!USCIS_PUSH_ON) return null;
  return (
    <BrowserPushAlert
      subscribePath="/block-alert/push"
      stopPath="/block-alert/push/stop"
      fields={form ? { block, form } : { block }}
      summary="Or a browser notification"
      explanation={`${ADDRESS} One notification goes out for each piece of news the email would bring. ${WAY_OUT}`}
      onMessage="This browser will be notified when there's news about this block."
      className={className}
    />
  );
}
