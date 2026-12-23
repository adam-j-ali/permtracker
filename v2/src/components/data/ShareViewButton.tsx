"use client";

import { useState } from "react";
import { CheckIcon, ShareNetworkIcon } from "@phosphor-icons/react";

import { buttonVariants } from "@/components/ui/button";

/**
 * "Share this view", beside a pick that lives in the address: a phone's share sheet takes the link, anywhere else it's
 * copied. One status line says what happened.
 */
export function ShareViewButton() {
  const [said, setSaid] = useState<{ ok: boolean; words: string } | null>(null);
  const share = async () => {
    const url = window.location.href;
    if (typeof navigator.share === "function") {
      // Closed without sharing, or refused: nothing to say.
      await navigator.share({ url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setSaid({ ok: true, words: "Link copied." });
    } catch {
      setSaid({ ok: false, words: "This browser didn't allow copying. Copy the address bar instead." });
    }
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <button type="button" onClick={share} className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11" })}>
        {said?.ok ? <CheckIcon size={18} weight="bold" aria-hidden="true" /> : <ShareNetworkIcon size={18} weight="bold" aria-hidden="true" />}
        Share this view
      </button>{" "}
      <span role="status" aria-live="polite" className="text-sm text-soft">
        {said?.words ?? ""}
      </span>
    </span>
  );
}
