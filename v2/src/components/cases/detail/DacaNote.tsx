"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { DACA_PAGE, dacaRenewalLines, INITIAL_REQUESTS_WORDS, initialRequestWaiting } from "@convex/lib/daca";
import { longDate } from "@convex/lib/months";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { SavedFactAsk } from "./SavedFactAsk";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";

const updated = longDate(DACA_PAGE.updated) ?? DACA_PAGE.updated;

/** USCIS's DACA page, with the day USCIS last updated it: where every DACA rule the road reads is from. */
function DacaPageLink(): ReactNode {
  return (
    <NewTabLink href={DACA_PAGE.url} className="min-h-11 font-semibold">
      {`USCIS's DACA page, updated ${updated}`}
    </NewTabLink>
  );
}

/**
 * Under a DACA road's renewal step: where the renewal window USCIS recommends stands today, counted from the end date on
 * the person's approval notice, and the page it comes from. Nothing once the renewal is filed, or with no end date.
 */
export function DacaRenewalNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const lines = dacaRenewalLines(caseData, readerToday(), (d) => longDate(d) ?? d);
  if (lines.length === 0) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      {lines.map((line, i) => (
        <p key={line} className={i === 0 ? "font-semibold" : undefined}>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ))}{" "}
      <p>
        <DacaPageLink />{" "}
        <Link href="/uscis-processing-times/i-821d#posted-follow" className="link inline-flex min-h-11 items-center font-semibold">
          <KeepWhole>Email me when USCIS posts a new I-821D time</KeepWhole>
        </Link>
      </p>{" "}
      <SavedFactAsk uses={["roadDays"]} />
    </div>
  );
}

/** Under a DACA road's decision while a first request waits: USCIS's own sentence on first requests, and its page. */
export function DacaInitialNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  if (!initialRequestWaiting(caseData)) return null;
  return (
    <p className={cn("text-base leading-relaxed", className)}>
      <KeepWhole>{`USCIS, ${updated}: “${INITIAL_REQUESTS_WORDS}”`}</KeepWhole>{" "}
      <DacaPageLink />
    </p>
  );
}
