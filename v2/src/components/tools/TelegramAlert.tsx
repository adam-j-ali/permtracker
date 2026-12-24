"use client";

import { useState } from "react";
import { ArrowSquareOutIcon, WarningIcon, CaretDownIcon } from "@phosphor-icons/react";
import { BrandMark } from "@/components/ui/brand-mark";

import { Button } from "@/components/ui/button";
import { EMPLOYER_CHANNELS_ON, QUEUE_CHANNELS_ON, TELEGRAM_ON } from "@/lib/alertChannels";
import { convexSiteUrl } from "@/lib/convexSite";
import { longDate } from "@convex/lib/months";
import type { DolQueue } from "@convex/lib/mailKinds";
import { isPermWageRequest } from "@/lib/flagCaseNumber";
import { cn } from "@/lib/utils";

/**
 * An alert as a Telegram message, folded under an alert's email form beside the browser notification
 * (convex/telegramAlerts.ts). The button asks the form's route for a one-time link; the link opens a chat with the
 * site's bot, and tapping Start there turns it on. The link carries a code, never what's followed. Nothing renders
 * while TELEGRAM_ON is off.
 */

export type TelegramPath =
  | "/case-alert/telegram"
  | "/uscis-alert/telegram"
  | "/block-alert/telegram"
  | "/bulletin-alert/telegram"
  | "/queue-alert/telegram"
  | "/employer-alert/telegram";

type State = { kind: "idle" } | { kind: "working" } | { kind: "ready"; url: string } | { kind: "refused"; message: string };

export interface TelegramAlertProps {
  path: TelegramPath;
  /** What the link stands for: the case number, the receipt, the block and form, or the line. */
  fields: Record<string, string>;
  /** What the person will get, said before they ask. */
  explanation: string;
  className?: string;
}

const WAY_OUT = "No email and no account. Send /stop in the chat to stop.";

export function TelegramAlert({ path, fields, explanation, className }: TelegramAlertProps) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const url = convexSiteUrl(path);
  if (!TELEGRAM_ON || !url) return null;

  async function makeLink() {
    if (state.kind === "working") return;
    setState({ kind: "working" });
    try {
      const res = await fetch(url!, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields) });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; url?: string; message?: string } | null;
      if (res.ok && body?.url && body.url.startsWith("https://t.me/")) setState({ kind: "ready", url: body.url });
      else setState({ kind: "refused", message: body?.message ?? "That didn't go through. Try again in a moment." });
    } catch {
      setState({ kind: "refused", message: "That didn't go through, which usually means the connection dropped." });
    }
  }

  return (
    <details className={cn("group print:hidden", className)}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-soft hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <CaretDownIcon className="size-3.5 shrink-0 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" weight="bold" aria-hidden="true" />{" "}
        Or a Telegram message
      </summary>{" "}
      <div className="pb-1 pl-5">
        <p className="max-w-2xl text-sm leading-relaxed text-soft">
          {explanation} {WAY_OUT}
        </p>{" "}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {state.kind === "ready" ? (
            <>
              <Button asChild variant="outline">
                <a href={state.url} target="_blank" rel="noopener noreferrer">
                  <BrandMark brand="telegram" />{" "}
                  Open Telegram, tap Start{" "}
                  <ArrowSquareOutIcon weight="bold" aria-hidden="true" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </Button>{" "}
              <p role="status" className="text-sm leading-relaxed text-soft">
                The link works once, within an hour.
              </p>
            </>
          ) : (
            <Button type="button" variant="outline" onClick={makeLink} loading={state.kind === "working"}>
              <BrandMark brand="telegram" />{" "}
              Get it on Telegram
            </Button>
          )}{" "}
          {state.kind === "refused" ? (
            <p role="alert" className="flex items-start gap-2 text-sm">
              <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0 text-data-warn-ink" aria-hidden="true" />{" "}
              {state.message}
            </p>
          ) : null}
        </div>
      </div>
    </details>
  );
}

/**
 * A DOL case's status (convex/telegramAlerts.ts, kind "case"), and for a PERM job's wage request, once DOL issues the
 * wage, each PERM case that may follow it (convex/lib/pipelineMatch.ts).
 */
export function CaseTelegramAlert({
  caseNumber,
  afterIssue = false,
  expires = null,
  className,
}: {
  caseNumber: string;
  /** DOL has issued this PERM job's wage: what's left to tell is the PERM that may follow it. */
  afterIssue?: boolean;
  expires?: string | null;
  className?: string;
}) {
  const until = expires ? `until the wage expires on ${longDate(expires) ?? expires}` : "until the wage expires";
  return (
    <TelegramAlert
      path="/case-alert/telegram"
      fields={{ caseNumber }}
      explanation={
        afterIssue
          ? `Our Telegram bot sends one message for each PERM case that may follow this wage request, ${until}.`
          : isPermWageRequest(caseNumber)
          ? "Our Telegram bot sends one message minutes after DOL's status for this wage request changes, and once DOL issues the wage, one for each PERM case that may follow it."
          : "Our Telegram bot sends one message minutes after DOL's status for this case changes."
      }
      className={className}
    />
  );
}

/** A USCIS receipt's status. */
export function ReceiptTelegramAlert({ receipt, className }: { receipt: string; className?: string }) {
  return (
    <TelegramAlert
      path="/uscis-alert/telegram"
      fields={{ receipt }}
      explanation="We check the receipt with USCIS every hour, and our Telegram bot sends one message when its status changes."
      className={className}
    />
  );
}

/** A receipt block's news, for one form or every form. */
export function BlockTelegramAlert({ block, form, className }: { block: string; form?: string; className?: string }) {
  return (
    <TelegramAlert
      path="/block-alert/telegram"
      fields={form ? { block, form } : { block }}
      explanation="Our Telegram bot sends one message for each piece of news the email would bring."
      className={className}
    />
  );
}

/** A visa bulletin line's move. `category` and `country` are the archive's keys ("EB2", "india"). */
export function BulletinTelegramAlert({ category, country, className }: { category: string; country: string; className?: string }) {
  return (
    <TelegramAlert
      path="/bulletin-alert/telegram"
      fields={{ category, country }}
      explanation="When a new visa bulletin moves this line's cutoff, our Telegram bot sends one message saying where it went."
      className={className}
    />
  );
}

/** DOL's queue reaching the month picked on the form (convex/telegramAlerts.ts, kind "queue"). Off with its switch. */
export function QueueTelegramAlert({
  queue,
  filingMonth,
  className,
}: {
  queue: DolQueue;
  filingMonth: string;
  className?: string;
}) {
  if (!QUEUE_CHANNELS_ON) return null;
  return (
    <TelegramAlert
      path="/queue-alert/telegram"
      fields={{ queue, filingMonth }}
      explanation="Our Telegram bot sends one message when DOL's queue reaches the month you picked above, and nothing after it."
      className={className}
    />
  );
}

/** DOL moving one employer's cases as a group (kind "employer"). The route looks the employer's name up itself. */
export function EmployerTelegramAlert({ slug, className }: { slug: string; className?: string }) {
  if (!EMPLOYER_CHANNELS_ON) return null;
  return (
    <TelegramAlert
      path="/employer-alert/telegram"
      fields={{ employer: slug }}
      explanation="Our Telegram bot sends one message on a day DOL moves this employer's cases as a group: five or more put on hold or taken off it, or a large batch decided."
      className={className}
    />
  );
}
