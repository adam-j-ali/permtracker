"use client";

import { useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { Button } from "@/components/ui/button";

/**
 * The chat's one-time "I agree", in place of the message box until the person has agreed (Privacy Policy section 6).
 * The chat's first provider is Gemini's free tier, where Google may use what it's sent to improve its products and its
 * people may read it, so the person says yes before anything they type leaves the site; /api/chat refuses until then.
 */
export function ChatConsentCard({ onAccept }: { onAccept: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const agree = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await onAccept();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="chat-consent-title" className="border-t-2 border-border bg-card p-4 text-sm">
      <h2 id="chat-consent-title" className="font-heading text-base font-bold">
        Before your first message
      </h2>{" "}
      <p className="mt-2 text-soft">
        The chat sends what you type to AI providers to answer you. Google&apos;s Gemini answers first, on its free
        tier, where Google may use what it&apos;s sent to improve its products and people at Google may read it. Don&apos;t
        type anything you wouldn&apos;t share.
      </p>{" "}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={agree} disabled={busy} className="min-h-[44px]">
          {busy ? "Saving…" : "I agree"}
        </Button>{" "}
        <IntentLink href="/privacy#ai-chat-assistant" className="link inline-flex min-h-[44px] items-center">
          What the Privacy Policy says
        </IntentLink>
      </div>{" "}
      {failed ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          That didn&apos;t save. Try again.
        </p>
      ) : null}
    </section>
  );
}
