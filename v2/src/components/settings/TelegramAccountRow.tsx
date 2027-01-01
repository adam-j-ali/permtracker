"use client";

import { useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { ArrowSquareOutIcon, CopyIcon, WarningIcon } from "@phosphor-icons/react";
import { BrandMark } from "@/components/ui/brand-mark";

import { api } from "@convex/_generated/api";
import { SavedFactAsk } from "@/components/cases/detail/SavedFactAsk";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";

/** The day a chat was linked, in Eastern time: "December 13, 2026". */
function linkedDay(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", year: "numeric" });
}

/**
 * Settings' Telegram row: link a Telegram chat to this account (convex/telegramAccount.ts), so the bot's /mine answers
 * with the road and the alerts. Connect makes a one-time code, shown once with the link that carries it; Disconnect
 * ends the link. Nothing shows while linking is off and no chat is linked; a link made while it was on keeps its
 * Disconnect, so it can always be ended here.
 */
export function TelegramAccountRow() {
  const state = useQuery(api.telegramAccount.state, {});
  const connect = useAction(api.telegramAccount.connect);
  const disconnect = useMutation(api.telegramAccount.disconnect);
  const [made, setMade] = useState<{ code: string; url: string } | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!state || (!state.on && !state.linked)) return null;

  async function makeCode() {
    setBusy(true);
    setRefusal(null);
    try {
      const r = await connect({});
      if (r.ok) setMade({ code: r.code, url: r.url });
      else setRefusal(r.message);
    } catch {
      setRefusal("That didn't go through, which usually means the connection dropped. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function unlink() {
    setBusy(true);
    try {
      const r = await disconnect({});
      setMade(null);
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
    } catch {
      toast.error("That didn't go through. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(`/link ${code}`);
      toast.success("Copied. Paste the code in your chat with the bot.");
    } catch {
      toast.error("Couldn't copy. Select and copy the code yourself.");
    }
  }

  return (
    <div className="mt-4 space-y-3">
      {state.linked ? (
        <>
          <p className="text-sm text-muted-foreground">
            A Telegram chat is linked to your account{state.linkedAt ? ` since ${linkedDay(state.linkedAt)}` : ""}. Send /mine there to
            see your road and your alerts.
          </p>{" "}
          <Button type="button" variant="outline" className="min-h-[44px]" onClick={unlink} loading={busy}>
            Disconnect Telegram
          </Button>{" "}
          <SavedFactAsk uses={["priorityOutside", "filingDayOutside"]} />
        </>
      ) : made ? (
        <div className="object p-4" role="status">
          <p className="text-sm font-bold">Open Telegram and tap Start, or send this to the bot. The code works once, for 15 minutes.</p>{" "}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 border-2 border-border bg-tint px-3 py-2 font-mono text-base">/link {made.code}</code>{" "}
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={() => copy(made.code)}>
              <CopyIcon aria-hidden="true" className="size-4" /> Copy
            </Button>{" "}
            <Button asChild variant="outline" className="min-h-[44px]">
              <a href={made.url} target="_blank" rel="noopener noreferrer">
                <BrandMark brand="telegram" />{" "}
                Open Telegram{" "}
                <ArrowSquareOutIcon weight="bold" aria-hidden="true" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Link your Telegram chat with our bot to see your road and your alerts there with /mine.
          </p>{" "}
          <Button type="button" variant="outline" className="min-h-[44px]" onClick={makeCode} loading={busy}>
            <BrandMark brand="telegram" />{" "}
            Connect Telegram
          </Button>
        </>
      )}{" "}
      {refusal ? (
        <p role="alert" className="flex items-start gap-2 text-sm">
          <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0 text-data-warn-ink" aria-hidden="true" />{" "}
          {refusal}
        </p>
      ) : null}
    </div>
  );
}
