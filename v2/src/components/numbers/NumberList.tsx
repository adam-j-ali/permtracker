"use client";

import { BellIcon, BellSlashIcon, DeviceMobileIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { FoldCaret } from "@/components/data/Fold";
import { sentenceCase } from "@/components/greenCard/sentenceCase";
import { ReceiptStatusBadge } from "@/components/receipts/ReceiptParts";
import { CaseStatusChip } from "@/components/ui/badge";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { SAMPLE_GROUP_WORD } from "@/lib/uscisSample";
import { cn } from "@/lib/utils";

/**
 * A list of case and receipt numbers, as the green card home ("Your numbers") and Settings both draw it: a box for each
 * case, a short row for each number (what it is, where it stands, whether a change reaches the person), and each row
 * opening on the rest.
 */

/** One case's numbers in their box, under the case's name when the list holds more than one. */
export function NumberGroup({ name, isPrivate, headingAs: H, of, children }: { name: string | null; /** The name is the person's own words or a client's. */ isPrivate: boolean; headingAs: "h3" | "h4"; of: "case" | "followed" | "all"; children: ReactNode }) {
  return (
    // Clipped at its edge, so a row's hover wash stays inside the box.
    <div className="object overflow-clip" data-numbers-of={of}>
      {name ? (
        <H className="border-b-2 border-foreground bg-tint px-4 py-3 font-heading text-lg font-bold leading-snug sm:px-5" data-private={isPrivate || undefined}>
          <KeepWhole>{name}</KeepWhole>
        </H>
      ) : null}{" "}
      <ul className="divide-y-2 divide-border">{children}</ul>
    </div>
  );
}

/** Where a number stands, in the agency's own words, and since when; `unread` says why there's no status yet. */
export function NumberStanding({ kind, status, grp, since, unread }: { kind: "case" | "receipt"; status: string | null; /** A receipt's status group, for its badge. */ grp?: string | null; since: string | null; unread: ReactNode }) {
  if (!status) return <span className="text-base">{unread}</span>;
  const words = sentenceCase(status);
  // A status the receipt's badge already says in the same word ("Denied") is said once.
  const badgeSays = !!grp && words.toLowerCase() === (SAMPLE_GROUP_WORD[grp] ?? grp).toLowerCase();
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold leading-snug">
      {kind === "case" ? <CaseStatusChip status={status} className="border-2 border-foreground px-2 py-0.5 text-sm font-bold" /> : null}{" "}
      {kind === "receipt" && grp ? <ReceiptStatusBadge grp={grp} /> : null}{" "}
      {kind === "case" || badgeSays ? null : <span>{words}</span>}{" "}
      {since ? <span className="font-normal text-muted-foreground">{`since ${formatAsOf(since) ?? since}`}</span> : null}
    </span>
  );
}

/** Whether a change to a number is emailed; "none" for one no email can follow. */
export type NumberAlert = "on" | "pending" | "off" | "none";
const ALERT_WORDS: Record<Exclude<NumberAlert, "none">, string> = { on: "Emails on", pending: "Waiting for you to confirm the email", off: "Emails off" };

/** One number: a row that says where it stands, and opens on `children`. */
export function NumberRow({
  form,
  number,
  standing,
  line,
  alert,
  phone = false,
  open = false,
  children,
}: {
  form: string;
  number: string;
  standing: ReactNode;
  /** A line under the status while the row is closed; open, the row's own words say it in full. */
  line?: { words: string; past: boolean } | null;
  alert: NumberAlert;
  /** This browser is notified too. */
  phone?: boolean;
  open?: boolean;
  children: ReactNode;
}) {
  const Bell = alert === "off" ? BellSlashIcon : BellIcon;
  return (
    <li>
      <details className="group/fold @container" data-fold="number" open={open}>
        <summary className="flex min-h-11 cursor-pointer list-none items-start gap-3 px-4 py-3 focus-visible:-outline-offset-4 sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="grid min-w-0 flex-1 grid-cols-1 gap-x-6 gap-y-1.5 [&>*]:min-w-0 @xl:grid-cols-[15rem_minmax(0,1fr)] @4xl:grid-cols-[24rem_minmax(0,1fr)]">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="border-2 border-foreground bg-card px-2 py-0.5 font-mono text-sm font-bold">
                <KeepWhole>{form}</KeepWhole>
              </span>{" "}
              <span className="font-mono text-base" data-private>
                {number}
              </span>
            </span>{" "}
            <span>
              {standing}{" "}
              {line ? <span className={cn("mt-1 block text-base group-open/fold:hidden", line.past ? "font-semibold text-data-warn-ink" : "text-muted-foreground")}>{line.words}</span> : null}
            </span>
          </span>{" "}
          <span className="flex shrink-0 items-center gap-3 pt-0.5">
            {phone ? (
              <>
                <DeviceMobileIcon aria-hidden="true" weight="fill" className="size-5 text-primary-text" /> <span className="sr-only">Notifications on in this browser</span>{" "}
              </>
            ) : null}
            {alert === "none" ? null : (
              <>
                <Bell aria-hidden="true" weight={alert === "on" ? "fill" : "regular"} className={cn("size-5", alert === "on" ? "text-primary-text" : "text-muted-foreground")} />{" "}
                <span className="sr-only">{ALERT_WORDS[alert]}</span>{" "}
              </>
            )}
            <FoldCaret />
          </span>
        </summary>{" "}
        <div className="space-y-3 px-4 pb-5 sm:px-5">{children}</div>
      </details>
    </li>
  );
}
