"use client";

import type { Icon } from "@phosphor-icons/react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { caseWriteErrorMessage } from "@/lib/caseWriteErrors";
import { toast } from "@/lib/toast";

/** What starting or stopping an alert came to, in words to show. */
export interface AlertReply {
  message: string;
  /** False when it was refused; the words say why. */
  ok?: boolean;
}

/**
 * One alert on one number: the button that starts it, or what it does now with its Stop. Every number's alerts are
 * switched by this one control, whichever agency they follow and however they reach the person.
 */
export function AlertControl({
  state,
  start,
  onWords,
  stop,
  compact = false,
  second = false,
}: {
  state: "on" | "pending" | "off";
  /** The button that starts it; null where it can't be started from here, and nothing is drawn while it's off. */
  start: { words: string; label: string; Icon: Icon; cta: string; run: () => Promise<AlertReply> } | null;
  /** Said beside Stop while it's on. */
  onWords: string;
  stop: { label: string; run: () => Promise<AlertReply> };
  /** The button alone, in a list with little room: outlined, so a list of them doesn't shout. */
  compact?: boolean;
  /** Beside another alert's button, which takes the filled look. */
  second?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const run = async (act: () => Promise<AlertReply>) => {
    setBusy(true);
    try {
      const { message, ok = true } = await act();
      if (ok) toast.success(message);
      else toast.error(message);
    } catch (error) {
      toast.error(caseWriteErrorMessage(error, "The alert couldn't be changed. Try again."));
    } finally {
      setBusy(false);
    }
  };
  if (state === "off") {
    return start && (
      <Button variant={second || compact ? "outline" : "default"} size="sm" className="min-h-11" loading={busy} aria-label={start.label} data-ph-capture-attribute-cta={start.cta} onClick={() => run(start.run)}>
        <start.Icon aria-hidden="true" className="size-4" />
        {start.words}
      </Button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {compact ? null : <span className="text-sm font-semibold">{state === "on" ? onWords : "Check your inbox to confirm the alert."}</span>}{" "}
      <Button variant="outline" size="sm" className="min-h-11" loading={busy} aria-label={stop.label} onClick={() => run(stop.run)}>
        Stop
      </Button>
    </span>
  );
}
