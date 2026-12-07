"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { stopEveryBrowserAlert } from "@/components/tools/BrowserPushAlert";
import { toast } from "@/lib/toast";

/**
 * The way out, in Settings, for browser notifications turned on from the site's pages with no account (a case, a
 * receipt, a receipt block, a bulletin line, DOL's queue reaching a month, an employer:
 * components/tools/BrowserPushAlert.tsx). They belong to the browser, not
 * the account, so they aren't listed; this stops every one this browser has, whichever page turned it on. The
 * app's own notifications above keep their switch.
 */
export function PageBrowserAlertsRow() {
  const [busy, setBusy] = useState(false);

  async function stopAll() {
    setBusy(true);
    try {
      const closed = await stopEveryBrowserAlert();
      if (closed === null) toast.error("That didn't go through. Try again in a moment.");
      else if (closed === 0) toast("This browser had none on.");
      else toast(`Stopped ${closed} browser ${closed === 1 ? "notification" : "notifications"}.`);
    } catch {
      toast.error("That didn't go through. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-sm font-medium text-foreground">Notifications from the site&apos;s pages</p>{" "}
        <p className="text-sm text-muted-foreground">
          Ones you turned on from a page in this browser, like a case&apos;s status or a visa bulletin line. Each page
          has its own stop too.
        </p>
      </div>{" "}
      <Button variant="outline" size="sm" className="min-h-[44px]" loading={busy} onClick={stopAll}>
        Stop them all
      </Button>
    </div>
  );
}
