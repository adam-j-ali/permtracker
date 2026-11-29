"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * While a typed receipt waits for the sample to read it, the page asks the server again every minute for 30 minutes
 * (typed numbers took a median of 17 minutes to be read, 26 at the 90th, before Nov 29 2026), so the queued card turns
 * into the status card without a reload. It renders nothing; the card it sits in is a polite live region, so a screen
 * reader hears the change.
 */
export function ReceiptQueuedRefresh({ everyMs = 60_000, times = 30 }: { everyMs?: number; times?: number }) {
  const router = useRouter();
  useEffect(() => {
    let left = times;
    const id = window.setInterval(() => {
      left -= 1;
      if (left < 0) {
        window.clearInterval(id);
        return;
      }
      router.refresh();
    }, everyMs);
    return () => window.clearInterval(id);
  }, [router, everyMs, times]);
  return null;
}
