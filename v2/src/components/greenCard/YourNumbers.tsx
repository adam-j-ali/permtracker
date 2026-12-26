"use client";

import Link from "next/link";
import { BellIcon, BellSlashIcon, PlusIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { FoldCaret } from "@/components/data/Fold";
import { Fold } from "@/components/greenCard/LaneAnswer";
import { sentenceCase } from "@/components/greenCard/sentenceCase";
import { ReceiptStatusBadge } from "@/components/receipts/ReceiptParts";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ApprovedBar } from "@/components/uscis/BlockMixBar";
import { ReceiptCadenceLine } from "@/components/uscis/ReceiptCadenceLine";
import { ReceiptRoad } from "@/components/uscis/ReceiptRoad";
import { formatAsOf } from "@/lib/dolFormat";
import { formatShareOf } from "@/lib/format";
import type { HomeNumber } from "@/lib/greenCard/home";
import { numberGroups } from "@/lib/greenCard/numberGroups";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { SAMPLE_GROUP_WORD } from "@/lib/uscisSample";
import { receiptRoad, type StepTimesDoc } from "@/lib/uscisSteps";
import { cn } from "@/lib/utils";

/** A receipt USCIS hasn't decided: silent updates come before a decision, and a decided one has none left to read. */
const isUndecided = (n: HomeNumber): boolean => n.kind === "receipt" && !["approved", "denied", "withdrawn", "closed", "revoked", "rejected"].includes(n.grp ?? "");

/**
 * "Your numbers": every case and receipt number the person holds, one short row each, kept together by the case it's
 * on with their own first. A row says the status, how its days stand against the usual, and whether it's emailed; it
 * opens on the rest, with the switch for its email. One number alone stands open: there's no list to keep short.
 */
export function YourNumbers({
  numbers,
  steps,
  roadKey,
  dolRoad,
  alertControl,
  headingAs: H,
  groupAs: G,
}: {
  numbers: readonly HomeNumber[];
  steps: StepTimesDoc | null;
  /** The case the home answers for: its numbers come first. */
  roadKey: string | null;
  /** A road through DOL can add a PERM case; a family or asylum road only USCIS receipts. */
  dolRoad: boolean;
  /** The switch for one number's email, where the account can change it here; null where it can't. */
  alertControl?: (n: HomeNumber) => ReactNode;
  headingAs: "h2" | "h3";
  groupAs: "h3" | "h4";
}) {
  const groups = numberGroups(numbers, roadKey);
  const named = groups.some((g) => g.whose);
  const undecided = numbers.filter(isUndecided).length;
  return (
    <section aria-labelledby="your-numbers" data-tour="gc-numbers">
      <H id="your-numbers" className={SECTION_TITLE}>
        Your numbers
      </H>{" "}
      {groups.length > 0 ? (
        <div className="mt-5 space-y-5">
          {groups.map((g) => (
            // Clipped at its edge, so a row's hover wash stays inside the box.
            <div key={g.key} className="object overflow-clip" data-numbers-of={g.whose ? "case" : named ? "followed" : "all"}>
              {named ? (
                <G className="border-b-2 border-foreground bg-tint px-4 py-3 font-heading text-lg font-bold leading-snug sm:px-5" data-private={g.whose?.named ? true : undefined}>
                  <KeepWhole>{g.whose?.title ?? "Receipts you follow"}</KeepWhole>
                </G>
              ) : null}{" "}
              <ul className="divide-y-2 divide-border">
                {g.numbers.map((n) => (
                  <NumberRow key={n.key} n={n} steps={steps} open={numbers.length === 1} readerSaid={undecided > 1} control={alertControl?.(n) ?? null} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-5 bg-tint p-5 text-base leading-relaxed">
          <KeepWhole>
            {dolRoad
              ? "Nothing of yours here yet. Add the receipt number on a USCIS notice, or your PERM case, and each one " +
                "shows here with its status and the day it was filed."
              : "Nothing of yours here yet. Add the receipt number on a USCIS notice, and it shows here with its status " +
                "and the day it was filed."}
          </KeepWhole>
        </p>
      )}{" "}
      <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-1">
        <Link href="/cases/new" className="link inline-flex min-h-11 items-center gap-2 text-base font-semibold">
          <PlusIcon aria-hidden="true" weight="bold" className="size-4" /> Add a case number
        </Link>{" "}
        {undecided > 1 ? (
          <Link href="/uscis-account-reader" className="link inline-flex min-h-11 items-center text-base font-semibold">
            Read their silent updates from your USCIS account
          </Link>
        ) : null}
      </div>{" "}
      {numbers.some((n) => n.kind === "receipt") ? (
        <ReceiptCadenceLine className="mt-2 max-w-3xl text-base leading-relaxed" offer={!alertControl && numbers.some((n) => n.kind === "receipt" && n.alert === "off")} />
      ) : null}
    </section>
  );
}

const ALERT_WORDS = { on: "Emails on", pending: "Waiting for you to confirm the email", off: "Emails off" } as const;

/** One number: a row that says where it stands, and opens on the comparison, its history and its email switch. */
function NumberRow({ n, steps, open, readerSaid, control }: { n: HomeNumber; steps: StepTimesDoc | null; open: boolean; readerSaid: boolean; control: ReactNode }) {
  const since = n.since ? formatAsOf(n.since) ?? n.since : null;
  const visits = n.road?.visits ?? [];
  const approved = n.block?.mix.groups.find((g) => g.key === "approved")?.n ?? 0;
  // A status the badge already says in the same word ("Denied") is said once.
  const badgeSays = !!n.grp && !!n.status && sentenceCase(n.status).toLowerCase() === (SAMPLE_GROUP_WORD[n.grp] ?? n.grp).toLowerCase();
  const status = n.status ? sentenceCase(n.status) : n.kind === "case" ? "Checking with DOL" : "Checking with USCIS";
  const Bell = n.alert === "off" ? BellSlashIcon : BellIcon;
  return (
    <li>
      <details className="group/fold @container" data-fold="number" open={open}>
        <summary className="flex min-h-11 cursor-pointer list-none items-start gap-3 px-4 py-3 focus-visible:-outline-offset-4 sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="grid min-w-0 flex-1 grid-cols-1 gap-x-6 gap-y-1.5 [&>*]:min-w-0 @xl:grid-cols-[15rem_minmax(0,1fr)]">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="border-2 border-foreground bg-card px-2 py-0.5 font-mono text-sm font-bold">
                <KeepWhole>{n.form}</KeepWhole>
              </span>{" "}
              <span className="font-mono text-base" data-private>
                {n.number}
              </span>
            </span>{" "}
            <span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold leading-snug">
                {n.grp ? <ReceiptStatusBadge grp={n.grp} /> : null}{" "}
                {badgeSays ? null : <span>{status}</span>}{" "}
                {since ? <span className="font-normal text-muted-foreground">{`since ${since}`}</span> : null}
              </span>{" "}
              {/* Open, the row's own sentence below says this in full. */}
              {n.brief ? <span className={cn("mt-1 block text-base group-open/fold:hidden", n.brief.past ? "font-semibold text-data-warn-ink" : "text-muted-foreground")}>{n.brief.words}</span> : null}
            </span>
          </span>{" "}
          <span className="flex shrink-0 items-center gap-3 pt-0.5">
            <Bell aria-hidden="true" weight={n.alert === "on" ? "fill" : "regular"} className={cn("size-5", n.alert === "on" ? "text-primary-text" : "text-muted-foreground")} />
            <span className="sr-only">{ALERT_WORDS[n.alert]}</span> <FoldCaret />
          </span>
        </summary>{" "}
        <div className="space-y-3 px-4 pb-5 sm:px-5">
          {n.compare ? (
            <p className="max-w-3xl text-base leading-relaxed">
              <KeepWhole>{n.compare}</KeepWhole>
            </p>
          ) : null}{" "}
          {n.insight ? (
            <p className="max-w-3xl text-base leading-relaxed">
              <KeepWhole>{n.insight}</KeepWhole>
            </p>
          ) : null}{" "}
          {visits.length > 1 || n.block ? (
            <div>
              {visits.length > 1 ? (
                <Fold name="road" summary={`Its timeline: ${visits.length} statuses`}>
                  <ReceiptRoad road={receiptRoad(visits)} form={n.form} source={n.road!.source} steps={steps} title="Its timeline" headingAs="h4" />
                </Fold>
              ) : null}{" "}
              {n.block ? (
                <Fold name="block" summary={`${n.block.form}s received the same days: ${formatShareOf(approved, n.block.mix.total)} approved`}>
                  <div className="mt-2 max-w-md">
                    <ApprovedBar mix={n.block.mix} label={`The ${n.block.form} cases in ${n.block.id}`} />{" "}
                    <Link href={`/uscis-receipt-blocks/${n.block.id}#form=${n.block.form}`} className="link mt-2 inline-flex min-h-11 items-center text-base">
                      Every case around it
                    </Link>
                  </div>
                </Fold>
              ) : null}
            </div>
          ) : null}{" "}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {control ?? (
              <p className="text-base">
                {n.alert === "on" ? "You get an email when it changes." : n.alert === "pending" ? "Confirm the email we sent to start its alerts." : "No email when it changes yet."}{" "}
                {n.alert === "off" ? (
                  <Link href="/settings?tab=notifications" className="link inline-flex min-h-11 items-center">
                    Your alert settings
                  </Link>
                ) : null}
              </p>
            )}{" "}
            <Link href={n.href} className="link inline-flex min-h-11 items-center text-base font-semibold">
              {n.kind === "case" ? "Open its case" : "Look it up"}
              <span className="sr-only" data-private>{`: ${n.form} ${n.number}`}</span>
            </Link>{" "}
            {isUndecided(n) && !readerSaid ? (
              <Link href="/uscis-account-reader" className="link inline-flex min-h-11 items-center text-base font-semibold">
                Read its silent updates from your USCIS account
              </Link>
            ) : null}
          </div>
        </div>
      </details>
    </li>
  );
}
