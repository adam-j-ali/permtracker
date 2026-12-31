import { FinePrint } from "@/components/data/FinePrint";
import { LiveTag } from "@/components/data/LiveTag";
import { SilentUpdateLine } from "@/components/uscis/SilentUpdateLine";
import { IntentLink } from "@/components/ui/intent-link";
import type { ReactNode } from "react";
import { ArrowSquareOutIcon, ClockIcon } from "@phosphor-icons/react/ssr";

import { keepWhole } from "@/components/ui/keep-whole";
import { ReceiptCadenceLine } from "@/components/uscis/ReceiptCadenceLine";
import { ReceiptQueuedRefresh } from "@/components/uscis/ReceiptQueuedRefresh";
import { checkStamp } from "@/lib/live";
import type { ReceiptLastStatus } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatDays } from "@/lib/format";
import { daysBetween, easternDay } from "@convex/lib/time";
import { pdHref } from "@/lib/priorityDateCohorts";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { receiptAdvice } from "@/lib/uscis/receiptAdvice";
import { receiptDoubt } from "@/lib/uscis/receipt";
import { statusPath, uscisStatusTitle } from "@/lib/uscis/statusGroups";
import { SAMPLE_GROUP_TINT, SAMPLE_GROUP_WORD, decidedOnLine, isOpenGroup, QUEUED_READ_MINUTES } from "@/lib/uscisSample";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { OWN_MEANING } from "@/lib/uscisStatusPages";

/**
 * A typed receipt's answer, first on /uscis-case-status: the last status our sample saw for this exact number, as a
 * badge in the site's one status code, with USCIS's own words, the form and the days. A number the sample hasn't read
 * yet gets the same card marked queued: it says the number was added and when it shows (typed numbers are read
 * first and the site takes their answers within minutes), and the page asks again by itself until it's in.
 */
// The forms of a green card case past PERM, whose readers ask how far people with their priority date have got.
const GREEN_CARD_FORMS = new Set(["I-140", "I-485", "I-485J", "I-765", "I-131"]);
// A case that ended without an approval has no place in that line, and an approved I-485 has reached its end.
const ahead = (seen: ReceiptLastStatus): boolean =>
  !!seen.form && GREEN_CARD_FORMS.has(seen.form) && (isOpenGroup(seen.grp) || (seen.grp === "approved" && seen.form !== "I-485"));

export function ReceiptStatusCard({
  receipt,
  seen,
  uscisUrl,
  meaningHref,
  queuedNote,
}: {
  receipt: string;
  seen: ReceiptLastStatus | null;
  uscisUrl: string;
  /** The status's own page, when it has one; else its place on the statuses page. */
  meaningHref?: string | null;
  /** What's already known around a number the sample hasn't read, shown under "queued". */
  queuedNote?: ReactNode;
}) {
  const external = (
    <a
      href={uscisUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-[44px] items-center gap-1 font-bold underline underline-offset-2 hover:text-primary"
    >
      Today&apos;s status on USCIS&apos;s site
      <ArrowSquareOutIcon className="h-4 w-4" aria-hidden="true" />
    </a>
  );

  if (!seen) {
    const doubt = receiptDoubt(receipt);
    return (
      <section aria-labelledby="status-card-title" aria-live="polite" className="object mt-8 p-5 sm:p-6">
        <p className="inline-flex items-center gap-2 border-2 border-foreground bg-muted px-3 py-1 text-sm font-bold">
          <ClockIcon className="h-4 w-4" weight="bold" aria-hidden="true" />
          Queued
        </p>{" "}
        <h2 id="status-card-title" className={`mt-3 ${SECTION_TITLE}`}>
          We haven&apos;t checked this number yet
        </h2>{" "}
        {doubt ? <p className="mt-3 max-w-2xl text-base font-bold leading-relaxed text-data-warn-ink">{doubt}</p> : null}{" "}
        {queuedNote}{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed">
          It&apos;s in our queue now, ahead of the rest of the receipts we check. Its status usually shows here within about{" "}
          {QUEUED_READ_MINUTES} minutes, and this page checks again by itself. The page&apos;s address holds the number, so you can bookmark
          it and come back.
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed">
          Still nothing after a few hours? USCIS&apos;s page most likely shows no case under it yet. Check each digit
          against your notice.
        </p>{" "}
        <p className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1">
          <IntentLink
            href="#watch"
            className="inline-flex min-h-[44px] items-center font-bold underline underline-offset-2 hover:text-primary"
          >
            Email me when it&apos;s in
          </IntentLink>{" "}
          {external}
        </p>
        <ReceiptQueuedRefresh />
      </section>
    );
  }

  const tint = SAMPLE_GROUP_TINT[seen.grp] ?? "flat";
  const elsewhere = decidedOnLine(seen.form ?? undefined);
  const checked = formatAsOf(seen.checked_on) ?? seen.checked_on;
  const uscisDay = seen.usc_on ?? null;
  const began = uscisDay ?? seen.since_on;
  const since = formatAsOf(began) ?? began;
  const held = uscisDay ? daysBetween(uscisDay, seen.checked_on) : 0;
  const title = uscisStatusTitle(seen.status);
  const todo = receiptAdvice(seen, easternDay());
  const means = title ? OWN_MEANING[title]?.means : null;
  return (
    <section aria-labelledby="status-card-title" aria-live="polite" className="object mt-8 p-5 sm:p-6">
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-muted-foreground">
        <span className="font-mono">{receipt}</span>{" "}
        {seen.form ? <span>{keepWhole(seen.form)}</span> : null}
      </p>{" "}
      <p className={`mt-3 inline-flex items-center gap-2 border-2 border-foreground px-3 py-1 text-base font-bold ${CASE_STATUS_FILL[tint]}`}>
        {SAMPLE_GROUP_WORD[seen.grp] ?? seen.grp}
      </p>{" "}
      <h2 id="status-card-title" className={`mt-3 ${SECTION_TITLE}`}>
        {seen.status}
      </h2>{" "}
      {means ? <p className="mt-3 max-w-2xl text-lg leading-relaxed">{keepWhole(means)}</p> : null}{" "}
      {elsewhere ? (
        <p className="mt-3 max-w-2xl border-l-4 border-foreground pl-3 text-base leading-relaxed">
          {keepWhole(elsewhere)}{" "}
          <IntentLink href="/uscis-case-status" className="font-bold underline underline-offset-2 hover:text-primary">
            Look up that receipt
          </IntentLink>
        </p>
      ) : null}{" "}
      {todo ? (
        <p className="mt-3 max-w-2xl text-lg leading-relaxed">
          <b>What to do:</b> {keepWhole(todo)}
        </p>
      ) : null}{" "}
      <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <dt className="text-sm font-semibold text-muted-foreground">We last checked it</dt>{" "}
          <dd className="mt-1 flex flex-wrap items-center gap-2 font-mono text-base font-bold">
            {checked} <LiveTag at={checkStamp(seen.checked_on)} />
          </dd>
        </div>{" "}
        <div>
          <dt className="text-sm font-semibold text-muted-foreground">
            {uscisDay ? "USCIS's date for this status" : "We first saw this status"}
          </dt>{" "}
          <dd className="mt-1 text-base">
            <span className="font-mono font-bold">{since}</span>{" "}
            {held > 0 ? <span>{`${formatDays(held)} by our last check`}</span> : null}
          </dd>
        </div>
      </dl>{" "}
      <p className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1">
        <IntentLink
          href={meaningHref ?? (title ? statusPath(title) : "/uscis-case-statuses")}
          className="inline-flex min-h-[44px] items-center font-bold underline underline-offset-2 hover:text-primary"
        >
          What this status means
        </IntentLink>{" "}
        {ahead(seen) ? (
          <IntentLink
            href={pdHref()}
            className="inline-flex min-h-[44px] items-center font-bold underline underline-offset-2 hover:text-primary"
          >
            How far people with your priority date have got
          </IntentLink>
        ) : null}{" "}
        {external}
      </p>{" "}
      <FinePrint summary="About this status" className="mt-1">
        <ReceiptCadenceLine followHref="#watch" followWords="Follow this receipt" className="max-w-2xl text-base leading-relaxed" />{" "}
        <SilentUpdateLine className="mt-2 max-w-2xl text-base leading-relaxed" />
      </FinePrint>
    </section>
  );
}
