"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { PlusIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { NumberGroup, NumberRow, NumberStanding } from "@/components/numbers/NumberList";
import { Fold } from "@/components/ui/fold";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ApprovedBar } from "@/components/uscis/BlockMixBar";
import { ReceiptCadenceLine } from "@/components/uscis/ReceiptCadenceLine";
import { ReceiptRoad } from "@/components/uscis/ReceiptRoad";
import { formatShareOf } from "@/lib/format";
import type { HomeNumber } from "@/lib/greenCard/home";
import { numberGroups } from "@/lib/greenCard/numberGroups";
import { unreadReceipt } from "@/lib/numberStatuses";
import { isFinalStatus } from "@convex/lib/uscisWatch";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { receiptRoad, type StepTimesDoc } from "@/lib/uscisSteps";

/** A receipt USCIS hasn't decided: silent updates come before a decision, and a decided one has none left to read. */
const isUndecided = (n: HomeNumber): boolean => n.kind === "receipt" && !isFinalStatus(n.grp, n.status);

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
            <NumberGroup key={g.key} name={named ? (g.whose?.title ?? "Receipts you follow") : null} isPrivate={g.whose?.named === true} headingAs={G} of={g.whose ? "case" : named ? "followed" : "all"}>
              {g.numbers.map((n) => (
                <HomeNumberRow key={n.key} n={n} steps={steps} open={numbers.length === 1} readerSaid={undecided > 1} control={alertControl?.(n) ?? null} />
              ))}
            </NumberGroup>
          ))}
        </div>
      ) : (
        <p className="mt-5 bg-tint p-5 text-base leading-relaxed">
          <KeepWhole>
            {dolRoad
              ? "Nothing of yours here yet. Add the receipt number on a USCIS notice, or your PERM case, and each one " +
                "shows here with the status and the filing day."
              : "Nothing of yours here yet. Add the receipt number on a USCIS notice, and the case shows here with the status " +
                "and the filing day."}
          </KeepWhole>
        </p>
      )}{" "}
      <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-1">
        <IntentLink href="/cases/new" className="link inline-flex min-h-11 items-center gap-2 text-base font-semibold">
          <PlusIcon aria-hidden="true" weight="bold" className="size-4" /> Add a case number
        </IntentLink>{" "}
        {undecided > 1 ? (
          <IntentLink href="/uscis-account-reader" className="link inline-flex min-h-11 items-center text-base font-semibold">
            See the silent updates in your USCIS account
          </IntentLink>
        ) : null}
      </div>{" "}
      {numbers.some((n) => n.kind === "receipt") ? (
        <ReceiptCadenceLine className="mt-2 max-w-3xl text-base leading-relaxed" offer={!alertControl && numbers.some((n) => n.kind === "receipt" && n.alert === "off")} />
      ) : null}
    </section>
  );
}

/** One number on the home: its row opens on the comparison, its history and its email switch. */
function HomeNumberRow({ n, steps, open, readerSaid, control }: { n: HomeNumber; steps: StepTimesDoc | null; open: boolean; readerSaid: boolean; control: ReactNode }) {
  const visits = n.road?.visits ?? [];
  const approved = n.block?.mix.groups.find((g) => g.key === "approved")?.n ?? 0;
  return (
    <NumberRow
      form={n.form}
      number={n.number}
      standing={<NumberStanding kind={n.kind} status={n.status} grp={n.grp} since={n.since} unread={n.kind === "case" ? "Checking with DOL" : unreadReceipt(n.alert === "on")} />}
      line={n.brief}
      alert={n.alert}
      open={open}
    >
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
            <Fold name="road" summary={`Receipt timeline: ${visits.length} statuses`}>
              <ReceiptRoad road={receiptRoad(visits)} form={n.form} source={n.road!.source} steps={steps} title="Receipt timeline" headingAs="h4" />
            </Fold>
          ) : null}{" "}
          {n.block ? (
            <Fold name="block" summary={`${n.block.form}s received the same days: ${formatShareOf(approved, n.block.mix.total)} approved`}>
              <div className="mt-2 max-w-md">
                <ApprovedBar mix={n.block.mix} label={`The ${n.block.form} cases in ${n.block.id}`} />{" "}
                <IntentLink href={`/uscis-receipt-blocks/${n.block.id}#form=${n.block.form}`} className="link mt-2 inline-flex min-h-11 items-center text-base">
                  Every case nearby
                </IntentLink>
              </div>
            </Fold>
          ) : null}
        </div>
      ) : null}{" "}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {control ?? (
          <p className="text-base">
            {n.alert === "on" ? "You get an email when the status changes." : n.alert === "pending" ? "Confirm the email we sent to start the alerts." : "No email when the status changes yet."}{" "}
            {n.alert === "off" ? (
              <IntentLink href="/settings?tab=numbers" className="link inline-flex min-h-11 items-center">
                Your alert settings
              </IntentLink>
            ) : null}
          </p>
        )}{" "}
        <IntentLink href={n.href} className="link inline-flex min-h-11 items-center text-base font-semibold">
          {n.kind === "case" ? "Open the case" : "Look up this number"}
          <span className="sr-only" data-private>{`: ${n.form} ${n.number}`}</span>
        </IntentLink>{" "}
        {isUndecided(n) && !readerSaid ? (
          <IntentLink href="/uscis-account-reader" className="link inline-flex min-h-11 items-center text-base font-semibold">
            See the silent updates in your USCIS account
          </IntentLink>
        ) : null}
      </div>
    </NumberRow>
  );
}
